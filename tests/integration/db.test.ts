import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL ?? "postgres://fleet:fleet@localhost:5432/fleet_test";
if (!new URL(url).pathname.endsWith("_test")) throw new Error("These tests empty the database. Its name must end in _test.");
process.env.DATABASE_URL = url;
const uploads = mkdtempSync(path.join(tmpdir(), "fleet-uploads-"));
process.env.UPLOAD_DIR = uploads;

const { db, closeDb } = await import("@/server/db");
const s = await import("@/server/schema");
const { createVehicle } = await import("@/server/services/vehicles");
const { saveMaintenance, moveAppointment, deleteMaintenance } = await import("@/server/services/maintenance");
const { addReading, readingConflict } = await import("@/server/services/mileage");
const { createBackup, restoreBackup } = await import("@/server/backup");
const { importTemplate, readImport, commitImport } = await import("@/server/import");
const { loadDemo, removeDemo } = await import("@/server/demo");
const { loadFleetState } = await import("@/server/queries/fleet");
const { prepareUpload, saveFile, store } = await import("@/server/storage");
const { maintenanceSchema, newVehicleSchema } = await import("@/lib/schemas");
const { createT } = await import("@/lib/i18n");

const today = "2026-06-15";
let user: { id: string; name: string };
let category: Record<string, string>;

const newVehicle = (registration = "01-123-AB", mileage = 100_000) => db.transaction((tx) => createVehicle(tx, user, {
  ...newVehicleSchema.parse({ manufacturer: "VW", model: "Golf", registration, category: "car", fuelType: "diesel", status: "operational", mileage: String(mileage) }), mileageDate: "2026-01-01",
}));
const save = (v: Record<string, unknown>) => db.transaction((tx) => saveMaintenance(tx, user, maintenanceSchema.parse(v), today));
const vehicle = async (id: string) => (await db.select().from(s.vehicles).where(eq(s.vehicles.id, id)))[0];
const service = (vehicleId: string, over: object = {}) => ({ vehicleId, categoryId: category["Engine oil replacement"], status: "completed", serviceDate: "2026-03-01", mileage: "105000", partsCost: "80", laborCost: "40", ...over });

beforeAll(async () => { await migrate(db, { migrationsFolder: "./drizzle" }); });
beforeEach(async () => {
  await db.execute(sql`truncate audit_logs, sessions, documents, expenses, mileage_logs, maintenance_records, problem_reports, vehicle_status_log, vehicles, providers, files, users, departments restart identity cascade`);
  [user] = await db.insert(s.users).values({ name: "Test Admin", email: "admin@test.local", role: "admin", passwordHash: "x", mustChangePassword: false }).returning();
  category = Object.fromEntries((await db.select().from(s.maintenanceCategories)).map((c) => [c.name, c.id]));
});
afterAll(async () => { await closeDb(); rmSync(uploads, { recursive: true, force: true }); });

describe("maintenance", () => {
  test("a completed service updates mileage, history, costs and the next reminder", async () => {
    const v = await newVehicle();
    await save(service(v.id));
    expect(await vehicle(v.id)).toMatchObject({ currentMileage: 105_000, previousMileage: 100_000, mileageDate: "2026-03-01" });
    const { rows } = await db.execute<{ total: string }>(sql`select sum(amount) as total from cost_ledger where vehicle_id = ${v.id}`);
    expect(Number(rows[0].total)).toBe(120);
    const oil = (await loadFleetState()).reminders.find((r) => r.vehicleId === v.id && r.label === "Engine oil replacement");
    expect(oil === undefined || oil.dueMileage === 115_000).toBe(true);
    expect((await db.select().from(s.auditLogs)).length).toBeGreaterThanOrEqual(2);
  });
  test("deleting a service takes back its mileage and cost", async () => {
    const v = await newVehicle();
    const r = await save(service(v.id));
    await db.transaction((tx) => deleteMaintenance(tx, user, r.id));
    expect(await vehicle(v.id)).toMatchObject({ currentMileage: 100_000, previousMileage: null });
    expect((await db.execute(sql`select 1 from cost_ledger`)).rows).toHaveLength(0);
  });
  test("work in progress takes the vehicle off the road until the last job ends", async () => {
    const v = await newVehicle();
    const a = await save({ ...service(v.id), status: "scheduled", serviceDate: "", mileage: "", scheduledDate: today });
    const b = await save({ ...service(v.id), status: "in_progress", serviceDate: "", mileage: "", scheduledDate: today });
    await db.transaction((tx) => moveAppointment(tx, user, a.id, "in_progress"));
    expect((await vehicle(v.id)).status).toBe("in_maintenance");
    await db.transaction((tx) => moveAppointment(tx, user, a.id, "cancelled"));
    expect((await vehicle(v.id)).status).toBe("in_maintenance");
    await save({ ...service(v.id), id: b.id, serviceDate: today });
    expect((await vehicle(v.id)).status).toBe("operational");
  });
  test("a problem report follows its job", async () => {
    const v = await newVehicle();
    const [p] = await db.insert(s.problemReports).values({ vehicleId: v.id, category: "brakes", description: "Squeaks", priority: "high", reportedBy: user.id }).returning();
    const status = async () => (await db.select().from(s.problemReports))[0].status;
    const job = await save({ ...service(v.id), status: "scheduled", serviceDate: "", mileage: "", scheduledDate: today, problemReportId: p.id });
    expect(await status()).toBe("converted");
    await save({ ...service(v.id), id: job.id, problemReportId: p.id });
    expect(await status()).toBe("resolved");
  });
  test("rejects future services and impossible mileage", async () => {
    const v = await newVehicle();
    await expect(save(service(v.id, { serviceDate: "2026-07-01" }))).rejects.toThrow();
    await expect(save(service(v.id, { mileage: "90000" }))).rejects.toThrow();
    expect(await db.select().from(s.maintenanceRecords)).toHaveLength(0);
  });
});

test("odometer readings must fit between their neighbours", async () => {
  const v = await newVehicle();
  await db.transaction((tx) => addReading(tx, { vehicleId: v.id, reading: 110_000, readingDate: "2026-05-01", source: "manual", userId: user.id }));
  const check = (date: string, km: number) => readingConflict(db, v.id, date, km, { sameDay: true });
  expect(await check("2026-03-01", 105_000)).toBeNull();
  expect(await check("2026-03-01", 111_000)).toMatchObject({ kind: "high" });
  expect(await check("2026-06-01", 109_000)).toMatchObject({ kind: "low" });
});

test("the database refuses duplicate plates and wrong totals", async () => {
  await newVehicle("01-123-AB");
  await expect(newVehicle("01 123 ab")).rejects.toMatchObject({ cause: { constraint: "vehicles_registration_uq" } });
  const v = await newVehicle("02-222-BB");
  await expect(db.insert(s.expenses).values({ vehicleId: v.id, category: "fuel", date: today, amount: -5 })).rejects.toThrow();
});

test("backup and restore bring everything back, files included", async () => {
  const v = await newVehicle();
  await save(service(v.id));
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
  const file = await db.transaction(async (tx) => saveFile(tx, await prepareUpload(new File([new Uint8Array(png)], "photo.png"), { imageOnly: true }), user.id));
  await db.insert(s.documents).values({ vehicleId: v.id, fileId: file.id, type: "other", title: "Photo" });
  const content = await store.get(file.storageKey);
  const { data, missing } = await createBackup();
  expect(missing).toEqual([]);
  const before = { v: await db.select().from(s.vehicles), m: await db.select().from(s.maintenanceRecords), l: await db.select().from(s.mileageLogs), c: await db.select().from(s.serviceIntervals) };

  await store.remove(file.storageKey);
  await db.delete(s.vehicles).where(eq(s.vehicles.id, v.id)).catch(() => {});
  await newVehicle("99-999-ZZ");
  await restoreBackup(data, user);
  expect({ v: await db.select().from(s.vehicles), m: await db.select().from(s.maintenanceRecords), l: await db.select().from(s.mileageLogs), c: await db.select().from(s.serviceIntervals) }).toEqual(before);
  expect(await store.get(file.storageKey)).toEqual(content);
  // Numbering goes on after the restored records.
  const next = await save({ ...service(v.id), status: "scheduled", serviceDate: "", mileage: "", scheduledDate: today });
  expect(next.number).toBe(before.m[0].number + 1);
});

test("a damaged or foreign file changes nothing", async () => {
  await newVehicle();
  await expect(restoreBackup(new Uint8Array([1, 2, 3]), user)).rejects.toThrow("not a backup file");
  expect(await db.select().from(s.vehicles)).toHaveLength(1);
});

test("uploads are checked by content, not by name", async () => {
  await expect(prepareUpload(new File(["<script>alert(1)</script>"], "invoice.pdf"))).rejects.toThrow();
  await expect(prepareUpload(new File(["MZ"], "x.png"), { imageOnly: true })).rejects.toThrow();
  await expect((async () => store.get("../../package.json"))()).rejects.toThrow();
  await expect((async () => store.put("../evil", Buffer.from("x")))()).rejects.toThrow();
});

test.each(["en", "sq"] as const)("Excel import with the %s template", async (locale) => {
  await newVehicle("01-123-AB");
  const t = createT(locale), wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await importTemplate(t)) as unknown as ExcelJS.Buffer);
  const ws = wb.worksheets[0], heads = (ws.getRow(1).values as string[]).slice(1).map((h) => h.replace(" *", ""));
  const row = (n: number, v: Record<string, unknown>) => { for (const [k, x] of Object.entries(v)) ws.getRow(n).getCell(heads.indexOf(t(k)) + 1).value = x as string; };
  row(2, { "Registration no.": "05-555-EE", Manufacturer: "Ford", Model: "Transit", Fuel: t("Diesel"), Category: t("Van"), Mileage: 84500, "Insurance until": "30.11.2026", Department: "Logistics" });
  row(3, { "Registration no.": "01 123 AB", Manufacturer: "VW", Model: "Golf", Fuel: t("Petrol"), Mileage: 5 });
  row(4, { "Registration no.": "06-666-FF", Manufacturer: "VW", Model: "Golf", Mileage: "abc" });
  const rows = await readImport(db, Buffer.from(await wb.xlsx.writeBuffer()), today);
  expect(rows.map((r) => r.errors.map((e) => e.field))).toEqual([[], ["Registration no."], ["Fuel", "Mileage"]]);
  expect(await db.transaction((tx) => commitImport(tx, user, rows, today))).toBe(1);
  const [v] = await db.select().from(s.vehicles).where(eq(s.vehicles.registration, "05-555-EE"));
  expect(v).toMatchObject({ category: "van", fuelType: "diesel", currentMileage: 84_500, insuranceExpiry: "2026-11-30" });
});

test("demo data can be removed without touching real records", async () => {
  const mine = await newVehicle("MY-001");
  await save(service(mine.id));
  await db.transaction((tx) => loadDemo(tx, user, today));
  expect((await db.select().from(s.vehicles)).length).toBe(57);
  const state = await loadFleetState();
  expect(state.reminders.some((r) => r.state === "overdue")).toBe(true);
  await removeDemo(user);
  expect((await db.select().from(s.vehicles)).map((v) => v.id)).toEqual([mine.id]);
  expect(await db.select().from(s.maintenanceRecords)).toHaveLength(1);
  expect(await db.select().from(s.expenses)).toHaveLength(0);
});
