import ExcelJS from "exceljs";
import { FUEL_TYPES, LABELS, TRANSMISSIONS, VEHICLE_CATEGORIES } from "../lib/constants";
import { createT, type T } from "../lib/i18n";
import { newVehicleSchema } from "../lib/schemas";
import { registrationKey } from "../lib/utils";
import type { Db, Tx } from "./db";
import { ActionError } from "./field-error";
import { departments, vehicles } from "./schema";
import { createVehicle } from "./services/vehicles";
import type { Day } from "../lib/dates";

const FIELDS = [
  ["registration", "Registration no.", "01-123-AB", true], ["manufacturer", "Manufacturer", "Volkswagen", true], ["model", "Model", "Golf", true], ["vin", "VIN", "WVWZZZ1KZ8W000001"],
  ["year", "Year", 2021], ["category", "Category", "Car"], ["fuelType", "Fuel", "Diesel", true], ["engineSize", "Engine size", "2.0 TDI"], ["transmission", "Transmission", "Manual"],
  ["mileage", "Mileage", 84500, true], ["mileageDate", "Mileage date", "2026-01-15"], ["department", "Department", "Sales"], ["driverName", "Driver", "Arben Krasniqi"],
  ["purchaseDate", "Purchase date", "2021-04-20"], ["purchasePrice", "Purchase price", 21500], ["insuranceExpiry", "Insurance until", "2026-11-30"],
  ["registrationExpiry", "Registration until", "2026-11-30"], ["inspectionExpiry", "Inspection until", "2026-11-30"], ["notes", "Notes", ""],
] as const;
export const MAX_IMPORT_ROWS = 1000;

export async function importTemplate(t: T): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t("Vehicles"), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(FIELDS.map((f) => t(f[1]) + (f[3] ? " *" : ""))).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155EEF" } };
  });
  FIELDS.forEach((f, i) => {
    ws.getColumn(i + 1).width = Math.max(14, t(f[1]).length + 4);
    const list = f[0] === "category" ? VEHICLE_CATEGORIES.map((c) => t(LABELS.vehicleCategory[c])) : f[0] === "fuelType" ? FUEL_TYPES.map((c) => t(LABELS.fuel[c])) : f[0] === "transmission" ? TRANSMISSIONS.map((c) => t(LABELS.transmission[c])) : null;
    for (let r = 2; list && r <= 500; r++) ws.getCell(r, i + 1).dataValidation = { type: "list", allowBlank: true, formulae: [`"${list.join(",")}"`] };
  });
  const help = wb.addWorksheet(t("Example"));
  help.addRow(FIELDS.map((f) => t(f[1])));
  help.addRow(FIELDS.map((f) => (typeof f[2] === "string" ? t(f[2]) : f[2])));
  help.columns.forEach((c) => (c.width = 18));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type ImportRow = { line: number; registration: string; vehicle: string; data?: ReturnType<typeof newVehicleSchema.parse> & { department: string | null }; errors: { field: string; message: string }[] };

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("text" in v) return String(v.text);
    return "";
  }
  return String(v).trim();
}
const dayText = (s: string) => s.replace(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);

/** Reads and checks every row without saving. Headers and options work in English and Albanian. */
export async function readImport(db: Db, data: Buffer, today: Day): Promise<ImportRow[]> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(data as unknown as ExcelJS.Buffer); } catch { throw new ActionError("The file could not be read. Use the Excel template (.xlsx)."); }
  const ws = wb.worksheets[0];
  if (!ws) throw new ActionError("The file has no sheet.");
  const sq = createT("sq");
  const norm = (s: string) => s.toLowerCase().replace(/[*\s]+/g, " ").trim();
  const byHeader = new Map(FIELDS.flatMap((f) => [[norm(f[1]), f[0]], [norm(sq(f[1])), f[0]]] as [string, string][]));
  const columns = new Map<number, string>();
  ws.getRow(1).eachCell((c, i) => { const f = byHeader.get(norm(cellText(c.value))); if (f) columns.set(i, f); });
  const missing = FIELDS.filter((f) => f[3] && ![...columns.values()].includes(f[0]));
  if (missing.length) throw new ActionError("Required columns are missing. Use the Excel template.");
  if (ws.rowCount > MAX_IMPORT_ROWS + 1) throw new ActionError("Import at most 1,000 vehicles at a time.");

  const option = <K extends string>(labels: Record<K, string>, text: string) =>
    (Object.keys(labels) as K[]).find((k) => [k, labels[k], sq(labels[k])].some((x) => norm(x) === norm(text))) ?? text;
  const existing = await db.select({ key: vehicles.registrationKey, vin: vehicles.vin }).from(vehicles);
  const keys = new Set(existing.map((e) => e.key)), vins = new Set(existing.map((e) => e.vin).filter(Boolean));
  const rows: ImportRow[] = [];
  for (let line = 2; line <= ws.rowCount; line++) {
    const raw: Record<string, string> = {};
    for (const [i, field] of columns) raw[field] = cellText(ws.getRow(line).getCell(i).value);
    if (!Object.values(raw).some(Boolean)) continue;
    const parsed = newVehicleSchema.safeParse({
      ...raw, status: "operational",
      category: raw.category ? option(LABELS.vehicleCategory, raw.category) : "car", fuelType: raw.fuelType ? option(LABELS.fuel, raw.fuelType) : undefined,
      transmission: raw.transmission ? option(LABELS.transmission, raw.transmission) : "",
      ...Object.fromEntries(["mileageDate", "purchaseDate", "insuranceExpiry", "registrationExpiry", "inspectionExpiry"].map((k) => [k, dayText(raw[k] ?? "")])),
    });
    const errors = parsed.success ? [] : parsed.error.issues.map((i) => ({ field: FIELDS.find((f) => f[0] === i.path[0])?.[1] ?? String(i.path[0]), message: i.message }));
    const key = registrationKey(raw.registration ?? "");
    if (key && keys.has(key)) errors.push({ field: "Registration no.", message: "This registration number is already used by another vehicle" });
    if (parsed.success && parsed.data.vin && vins.has(parsed.data.vin)) errors.push({ field: "VIN", message: "This VIN is already used by another vehicle" });
    if (parsed.success && parsed.data.mileageDate && parsed.data.mileageDate > today) errors.push({ field: "Mileage date", message: "The date can not be in the future" });
    keys.add(key);
    if (parsed.success && parsed.data.vin) vins.add(parsed.data.vin);
    rows.push({ line, registration: raw.registration ?? "", vehicle: `${raw.manufacturer ?? ""} ${raw.model ?? ""}`.trim(), errors, data: parsed.success ? { ...parsed.data, department: raw.department || null } : undefined });
  }
  if (!rows.length) throw new ActionError("The file has no vehicles.");
  return rows;
}

export async function commitImport(tx: Tx, user: { id: string; name: string }, rows: ImportRow[], today: Day) {
  const good = rows.filter((r) => r.data && !r.errors.length);
  const names = [...new Set(good.map((r) => r.data!.department).filter((d): d is string => !!d))];
  const known = new Map((await tx.select().from(departments)).map((d) => [d.name.toLowerCase(), d.id]));
  for (const name of names) {
    if (!known.has(name.toLowerCase())) known.set(name.toLowerCase(), (await tx.insert(departments).values({ name: name.slice(0, 60) }).returning())[0].id);
  }
  for (const { data } of good) {
    const { department, ...v } = data!;
    await createVehicle(tx, user, { ...v, departmentId: department ? known.get(department.toLowerCase())! : null, mileageDate: v.mileageDate ?? today }, "import");
  }
  return good.length;
}
