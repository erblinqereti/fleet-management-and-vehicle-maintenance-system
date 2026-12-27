import { and, eq, isNull, sql } from "drizzle-orm";
import { LABELS } from "../lib/constants";
import { addMonths, endOfMonth, startOfMonth, startOfYear, type Day } from "../lib/dates";
import type { Formatter } from "../lib/format";
import type { T } from "../lib/i18n";
import { param, recordNo, type SearchParams } from "../lib/utils";
import type { CurrentUser } from "./auth";
import { db } from "./db";
import { loadFleetState } from "./queries/fleet";
import { listCosts, listMaintenance, listVehicles } from "./queries/lists";
import { availability, between, costByServiceCategory, costByType, costByVehicle, costMonths, costTotal } from "./queries/stats";
import { vehicles } from "./schema";

export type ColumnType = "text" | "money" | "number" | "km" | "date" | "percent";
export type Column = { key: string; label: string; type: ColumnType; total?: boolean; width?: number };
export type Cell = string | number | null;
export type Report = {
  id: ReportId;
  title: string;
  subtitle: string;
  summary: { label: string; value: string }[];
  columns: Column[];
  rows: Record<string, Cell>[];
  chart?: { title: string; labels: string[]; values: number[]; type: ColumnType };
};
export const REPORTS = {
  fleet: "Entire fleet", vehicle: "Single vehicle", monthly: "Monthly maintenance expenses", annual: "Annual maintenance expenses",
  category: "Maintenance by category", overdue: "Overdue maintenance", upcoming: "Upcoming maintenance", availability: "Vehicle availability",
  comparison: "Cost comparison between vehicles", maintenance: "Maintenance records", expenses: "Expense list",
} as const;
export type ReportId = keyof typeof REPORTS;
/** Which filters each report uses, so the page shows only those. */
export const REPORT_FILTERS: Record<ReportId, { period?: boolean; vehicle?: "optional" | "required" }> = {
  fleet: {}, vehicle: { vehicle: "required", period: true }, monthly: { period: true, vehicle: "optional" }, annual: { vehicle: "optional" }, category: { period: true, vehicle: "optional" },
  overdue: { vehicle: "optional" }, upcoming: { vehicle: "optional" }, availability: { period: true }, comparison: { period: true }, maintenance: { period: true, vehicle: "optional" }, expenses: { period: true, vehicle: "optional" },
};

const sumOf = (rows: Record<string, Cell>[], key: string) => rows.reduce((s, r) => s + Number(r[key] ?? 0), 0);

export async function buildReport(id: ReportId, sp: SearchParams, ctx: { user: CurrentUser; t: T; f: Formatter; today: Day; timeZone: string }): Promise<Report> {
  const { user, t, f, today } = ctx;
  const from = param(sp, "from") ?? startOfYear(today), to = param(sp, "to") ?? today;
  const vehicleId = param(sp, "vehicle");
  const [vehicle] = vehicleId ? await db.select().from(vehicles).where(eq(vehicles.id, vehicleId)) : [];
  const scoped = vehicle ? ` · ${vehicle.registration} ${vehicle.manufacturer} ${vehicle.model}` : "";
  const period = `${f.date(from)} – ${f.date(to)}${scoped}`;
  const base = { id, title: t(REPORTS[id]), summary: [], subtitle: period };
  const col = (key: string, label: string, type: ColumnType = "text", o: Partial<Column> = {}): Column => ({ key, label: t(label), type, ...o });

  switch (id) {
    case "fleet": {
      const [{ rows }, costs, state] = await Promise.all([
        listVehicles(user, sp, { all: true }), costByVehicle(between(startOfYear(today), today)), loadFleetState(),
      ]);
      const spent = new Map(costs.map((c) => [c.vehicleId, c.total]));
      const data = rows.map(({ v, department, driver }) => ({
        registration: v.registration, vehicle: `${v.manufacturer} ${v.model}`, vin: v.vin, year: v.year, category: t(LABELS.vehicleCategory[v.category]), fuel: t(LABELS.fuel[v.fuelType]),
        engine: v.engineSize, transmission: v.transmission && t(LABELS.transmission[v.transmission]), status: t(LABELS.vehicleStatus[v.status]), mileage: v.currentMileage,
        department, driver, insurance: v.insuranceExpiry, reg: v.registrationExpiry, inspection: v.inspectionExpiry, purchased: v.purchaseDate, price: v.purchasePrice,
        health: state.health.get(v.id)?.score ?? null, cost: spent.get(v.id) ?? 0,
      }));
      return {
        ...base, subtitle: f.date(today), rows: data,
        summary: [{ label: t("Vehicles"), value: f.number(data.length) }, { label: t("Expenses this year"), value: f.money(sumOf(data, "cost")) }],
        columns: [
          col("registration", "Registration no."), col("vehicle", "Vehicle", "text", { width: 1.7 }), col("vin", "VIN", "text", { width: 1.8 }), col("year", "Year", "text", { width: 0.6 }), col("category", "Category"), col("fuel", "Fuel"),
          col("engine", "Engine size"), col("transmission", "Transmission"), col("status", "Status", "text", { width: 1.2 }), col("mileage", "Mileage", "km"), col("department", "Department", "text", { width: 1.2 }), col("driver", "Driver", "text", { width: 1.3 }),
          col("insurance", "Insurance until", "date"), col("reg", "Registration until", "date"), col("inspection", "Inspection until", "date"), col("purchased", "Purchase date", "date"), col("price", "Purchase price", "money"),
          col("health", "Health score", "number"), col("cost", "Expenses this year", "money", { total: true }),
        ],
      };
    }
    case "vehicle":
    case "maintenance": {
      const { rows } = id === "vehicle" && !vehicle ? { rows: [] } : await listMaintenance(id === "vehicle" ? { from, to, sort: "date", dir: "asc" } : { ...sp, from, to }, { all: true, vehicleId: vehicle?.id });
      const data = rows.map(({ m, vehicle: v, category, provider }) => ({
        number: recordNo(m.number), date: m.serviceDate ?? m.scheduledDate, registration: v.registration, category: t(category), description: m.description, mileage: m.mileage,
        provider, invoice: m.invoiceNumber, status: t(LABELS.maintenanceStatus[m.status]), parts: m.partsCost, labor: m.laborCost, total: m.status === "completed" ? m.totalCost : 0,
      }));
      const all = vehicle ? await costTotal(between(from, to, vehicle.id)) : null;
      return {
        ...base, rows: data,
        summary: [
          { label: t("Records"), value: f.number(data.length) }, { label: t("Maintenance cost"), value: f.money(sumOf(data, "total")) },
          ...(all ? [{ label: t("All expenses"), value: f.money(all.total) }] : []), ...(vehicle ? [{ label: t("Current mileage"), value: f.km(vehicle.currentMileage) }] : []),
        ],
        columns: [
          col("number", "No.", "text", { width: 0.8 }), col("date", "Date", "date"), ...(id === "vehicle" ? [] : [col("registration", "Registration no.")]), col("category", "Category", "text", { width: 1.6 }), col("description", "Work performed", "text", { width: 2.4 }),
          col("mileage", "Mileage", "km"), col("provider", "Service provider", "text", { width: 1.5 }), col("invoice", "Invoice no."), col("status", "Status"),
          col("parts", "Parts", "money", { total: true }), col("labor", "Labor", "money", { total: true }), col("total", "Total", "money", { total: true }),
        ],
      };
    }
    case "monthly": {
      const keys: string[] = [];
      for (let m = startOfMonth(from); m <= to && keys.length < 120; m = addMonths(m, 1)) keys.push(m.slice(0, 7));
      const months = await costMonths(keys.length ? keys : [to.slice(0, 7)], vehicle?.id);
      const data = months.map((m) => ({ month: f.month(m.month), maintenance: m.maintenance, other: m.other, total: m.total }));
      return {
        ...base, rows: data, subtitle: `${f.date(startOfMonth(from))} – ${f.date(endOfMonth(to))}${scoped}`,
        summary: [{ label: t("Maintenance cost"), value: f.money(sumOf(data, "maintenance")) }, { label: t("Monthly average"), value: f.money(sumOf(data, "maintenance") / data.length) }, { label: t("All expenses"), value: f.money(sumOf(data, "total")) }],
        columns: [col("month", "Month"), col("maintenance", "Maintenance", "money", { total: true }), col("other", "Other expenses", "money", { total: true }), col("total", "Total", "money", { total: true })],
        chart: { title: t("Maintenance cost per month"), labels: months.map((m) => f.monthShort(m.month)), values: months.map((m) => m.maintenance), type: "money" },
      };
    }
    case "annual": {
      const res = await db.execute<{ year: string; maintenance: number; total: number; services: number }>(sql`
        select to_char(date, 'YYYY') as year, sum(amount)::float8 as total,
          coalesce(sum(amount) filter (where category in ('maintenance','parts','labor','tires')), 0)::float8 as maintenance,
          count(distinct source_id) filter (where source = 'maintenance')::int as services
        from cost_ledger ${vehicle ? sql`where vehicle_id = ${vehicle.id}` : sql``} group by 1 order by 1`);
      const data = res.rows.map((r, i) => {
        const prev = res.rows[i - 1]?.maintenance;
        return { year: r.year, services: r.services, maintenance: r.maintenance, other: r.total - r.maintenance, total: r.total, change: prev ? Math.round((r.maintenance / prev - 1) * 1000) / 10 : null };
      });
      return {
        ...base, subtitle: t("All years") + scoped, rows: data, summary: [{ label: t("Maintenance cost"), value: f.money(sumOf(data, "maintenance")) }, { label: t("All expenses"), value: f.money(sumOf(data, "total")) }],
        columns: [col("year", "Year"), col("services", "Services with cost", "number", { total: true }), col("maintenance", "Maintenance", "money", { total: true }), col("change", "Change to previous year", "percent"), col("other", "Other expenses", "money", { total: true }), col("total", "Total", "money", { total: true })],
        chart: { title: t("Maintenance cost per year"), labels: data.map((d) => d.year), values: data.map((d) => d.maintenance), type: "money" },
      };
    }
    case "category": {
      const [rows, types] = await Promise.all([costByServiceCategory(from, to, vehicle?.id), costByType(between(from, to, vehicle?.id))]);
      const total = rows.reduce((s, r) => s + r.total, 0);
      const data = rows.map((r) => ({ category: t(r.category), services: r.services, average: r.total / r.services, share: total ? Math.round((r.total / total) * 1000) / 10 : 0, total: r.total }));
      return {
        ...base, rows: data,
        summary: types.slice(0, 4).map((x) => ({ label: t(LABELS.expense[x.category]), value: f.money(x.total) })),
        columns: [col("category", "Category", "text", { width: 2 }), col("services", "Services", "number", { total: true }), col("average", "Average cost", "money"), col("share", "Share", "percent"), col("total", "Total", "money", { total: true })],
        chart: { title: t("Cost by maintenance category"), labels: data.slice(0, 12).map((d) => d.category), values: data.slice(0, 12).map((d) => d.total), type: "money" },
      };
    }
    case "overdue":
    case "upcoming": {
      const state = await loadFleetState(and(isNull(vehicles.archivedAt), vehicle ? eq(vehicles.id, vehicle.id) : undefined));
      const data = state.reminders.filter((r) => (id === "overdue" ? r.state === "overdue" : r.state === "due_soon" || r.state === "upcoming")).map((r) => ({
        registration: r.registration, vehicle: r.vehicle, service: t(r.label), state: t(LABELS.reminder[r.state]), date: r.dueDate, days: r.daysLeft, mileage: r.dueMileage, km: r.kmLeft,
        note: [r.appointment && `${t("Scheduled")} ${f.date(r.appointment.date)}`, r.mileageOutdated && t("Mileage needs updating")].filter(Boolean).join(" · ") || null,
      }));
      return {
        ...base, rows: data, subtitle: f.date(today) + scoped,
        summary: [{ label: t("Entries"), value: f.number(data.length) }, { label: t("Vehicles"), value: f.number(new Set(data.map((d) => d.registration)).size) }, { label: t("Vehicles with outdated mileage"), value: f.number(state.outdated.length) }],
        columns: [col("registration", "Registration no."), col("vehicle", "Vehicle", "text", { width: 1.6 }), col("service", "Due", "text", { width: 1.8 }), col("state", "Status"), col("date", "Due date", "date"), col("days", "Days left", "number"),
          col("mileage", "Due at", "km"), col("km", "Distance left", "km"), col("note", "Note", "text", { width: 1.8 })],
      };
    }
    case "availability": {
      const rows = await availability(from, to, ctx.timeZone);
      const data = rows.map((r) => ({ registration: r.registration, vehicle: r.vehicle, tracked: Math.round(r.tracked / 2.4) / 10, down: Math.round(r.down / 2.4) / 10, stops: r.stops, percent: r.percent }));
      const tracked = rows.reduce((s, r) => s + r.tracked, 0), down = rows.reduce((s, r) => s + r.down, 0);
      const worstRows = data.filter((d) => d.down > 0).slice(0, 12);
      return {
        ...base, rows: data,
        summary: [{ label: t("Fleet availability"), value: tracked ? f.percent(Math.round((1 - down / tracked) * 1000) / 10) : "–" }, { label: t("Days off the road"), value: f.number(down / 24, 1) }],
        columns: [col("registration", "Registration no."), col("vehicle", "Vehicle", "text", { width: 1.8 }), col("tracked", "Days recorded", "number"), col("down", "Days off the road", "number", { total: true }), col("stops", "Times off the road", "number", { total: true }), col("percent", "Availability", "percent")],
        chart: worstRows.length ? { title: t("Days off the road"), labels: worstRows.map((d) => d.registration), values: worstRows.map((d) => d.down), type: "number" } : undefined,
      };
    }
    case "comparison": {
      const rows = await costByVehicle(between(from, to));
      const data = rows.map((r) => ({ registration: r.registration, vehicle: `${r.manufacturer} ${r.model}`, mileage: r.mileage, maintenance: r.maintenance, fuel: r.fuel, other: r.total - r.maintenance - r.fuel, total: r.total }));
      const total = sumOf(data, "maintenance");
      return {
        ...base, rows: data,
        summary: [{ label: t("Vehicles with expenses"), value: f.number(data.length) }, { label: t("Average maintenance per vehicle"), value: f.money(data.length ? total / data.length : 0) }, { label: t("All expenses"), value: f.money(sumOf(data, "total")) }],
        columns: [col("registration", "Registration no."), col("vehicle", "Vehicle", "text", { width: 1.8 }), col("mileage", "Current mileage", "km"), col("maintenance", "Maintenance", "money", { total: true }), col("fuel", "Fuel", "money", { total: true }), col("other", "Other expenses", "money", { total: true }), col("total", "Total", "money", { total: true })],
        chart: { title: t("Highest total cost"), labels: data.slice(0, 12).map((d) => d.registration), values: data.slice(0, 12).map((d) => d.total), type: "money" },
      };
    }
    case "expenses": {
      const { rows, amount } = await listCosts({ ...sp, from, to }, { all: true });
      const data = rows.map((r) => ({ date: r.c.date, registration: r.registration, vehicle: r.registration ? `${r.manufacturer} ${r.model}` : t("Whole fleet"), category: t(LABELS.expense[r.c.category]), description: [r.service && t(r.service), r.description].filter(Boolean).join(" · "), invoice: r.invoice, amount: r.c.amount }));
      return {
        ...base, rows: data, summary: [{ label: t("Entries"), value: f.number(data.length) }, { label: t("Total"), value: f.money(amount) }],
        columns: [col("date", "Date", "date"), col("registration", "Registration no."), col("vehicle", "Vehicle", "text", { width: 1.6 }), col("category", "Type", "text", { width: 1.2 }), col("description", "Description", "text", { width: 2.6 }), col("invoice", "Invoice no."), col("amount", "Amount", "money", { total: true })],
      };
    }
  }
}

export function formatCell(value: Cell, type: ColumnType, f: Formatter): string {
  if (value === null || value === undefined || value === "") return "–";
  if (type === "text") return String(value);
  if (type === "date") return f.date(String(value));
  const n = Number(value);
  return type === "money" ? f.money(n) : type === "km" ? f.km(n) : type === "percent" ? f.percent(n) : f.number(n, n % 1 ? 1 : 0);
}
export const columnTotals = (r: Report) => Object.fromEntries(r.columns.filter((c) => c.total).map((c) => [c.key, sumOf(r.rows, c.key)]));
