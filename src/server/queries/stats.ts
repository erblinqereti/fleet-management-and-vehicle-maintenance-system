import { and, count, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { MAINTENANCE_COST_CATEGORIES, VEHICLE_STATUSES, type ExpenseCategory } from "../../lib/constants";
import { addDays, endOfMonth, lastMonths, type Day } from "../../lib/dates";
import { db } from "../db";
import { costLedger, maintenanceCategories, maintenanceRecords, vehicles } from "../schema";

const amount = sql<number>`coalesce(sum(${costLedger.amount}), 0)::float8`;
export const isMaintenanceCost = inArray(costLedger.category, [...MAINTENANCE_COST_CATEGORIES]);
export const between = (from: Day, to: Day, vehicleId?: string) =>
  and(gte(costLedger.date, from), lte(costLedger.date, to), vehicleId ? eq(costLedger.vehicleId, vehicleId) : undefined);

export async function costTotal(where: SQL | undefined) {
  const [r] = await db.select({ total: amount, maintenance: sql<number>`coalesce(sum(${costLedger.amount}) filter (where ${isMaintenanceCost}), 0)::float8` }).from(costLedger).where(where);
  return r;
}

/** One entry per month, including months without costs. */
export async function costByMonth(today: Day, months: number, vehicleId?: string) {
  const keys = lastMonths(today, months);
  return costMonths(keys, vehicleId);
}
export async function costMonths(keys: string[], vehicleId?: string) {
  const month = sql<string>`to_char(${costLedger.date}, 'YYYY-MM')`;
  const rows = await db.select({ month, total: amount, maintenance: sql<number>`coalesce(sum(${costLedger.amount}) filter (where ${isMaintenanceCost}), 0)::float8` })
    .from(costLedger).where(between(keys[0] + "-01", endOfMonth(keys.at(-1)! + "-01"), vehicleId)).groupBy(month);
  const by = new Map(rows.map((r) => [r.month, r]));
  return keys.map((m) => {
    const r = by.get(m);
    return { month: m, maintenance: r?.maintenance ?? 0, other: Math.round(((r?.total ?? 0) - (r?.maintenance ?? 0)) * 100) / 100, total: r?.total ?? 0 };
  });
}

export async function costByVehicle(where: SQL | undefined, limit?: number, maintenanceOnly = false) {
  const q = db.select({
    vehicleId: vehicles.id, registration: vehicles.registration, manufacturer: vehicles.manufacturer, model: vehicles.model, mileage: vehicles.currentMileage,
    total: amount, maintenance: sql<number>`coalesce(sum(${costLedger.amount}) filter (where ${isMaintenanceCost}), 0)::float8`,
    fuel: sql<number>`coalesce(sum(${costLedger.amount}) filter (where ${costLedger.category} = 'fuel'), 0)::float8`,
  }).from(costLedger).innerJoin(vehicles, eq(vehicles.id, costLedger.vehicleId)).where(and(where, maintenanceOnly ? isMaintenanceCost : undefined))
    .groupBy(vehicles.id).orderBy(desc(amount)).$dynamic();
  return limit ? q.limit(limit) : q;
}

export const costByType = (where: SQL | undefined) => db.select({ category: sql<ExpenseCategory>`${costLedger.category}`, total: amount })
  .from(costLedger).where(where).groupBy(costLedger.category).orderBy(desc(amount));

export const costByServiceCategory = (from: Day, to: Day, vehicleId?: string) => {
  const cost = sql<number>`coalesce(sum(${maintenanceRecords.totalCost}), 0)::float8`;
  return db.select({ category: maintenanceCategories.name, services: count(), total: cost }).from(maintenanceRecords)
    .innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId))
    .where(and(eq(maintenanceRecords.status, "completed"), gte(maintenanceRecords.serviceDate, from), lte(maintenanceRecords.serviceDate, to), vehicleId ? eq(maintenanceRecords.vehicleId, vehicleId) : undefined))
    .groupBy(maintenanceCategories.id).orderBy(desc(cost));
};

export async function servicesByMonth(today: Day, months: number) {
  const keys = lastMonths(today, months);
  const month = sql<string>`to_char(${maintenanceRecords.serviceDate}, 'YYYY-MM')`;
  const rows = await db.select({ month, n: count() }).from(maintenanceRecords)
    .where(and(eq(maintenanceRecords.status, "completed"), gte(maintenanceRecords.serviceDate, keys[0] + "-01"))).groupBy(month);
  const by = new Map(rows.map((r) => [r.month, r.n]));
  return keys.map((m) => ({ month: m, count: by.get(m) ?? 0 }));
}

export async function vehicleStatusCounts(scope?: SQL) {
  const rows = await db.select({ status: vehicles.status, n: count() }).from(vehicles).where(and(isNull(vehicles.archivedAt), scope)).groupBy(vehicles.status);
  const by = new Map(rows.map((r) => [r.status, r.n]));
  const counts = Object.fromEntries(VEHICLE_STATUSES.map((s) => [s, by.get(s) ?? 0])) as Record<(typeof VEHICLE_STATUSES)[number], number>;
  return { ...counts, total: rows.reduce((s, r) => s + r.n, 0) };
}

/**
 * Hours each vehicle was off the road in the period, from the status log. Time before the vehicle
 * was added to the system is left out, so new vehicles are not shown as available for days nobody recorded.
 */
export async function availability(from: Day, to: Day, timeZone: string, department?: string) {
  const start = sql`(${from}::date::timestamp at time zone ${timeZone})`;
  const end = sql`least((${addDays(to, 1)}::date::timestamp at time zone ${timeZone}), now())`;
  const res = await db.execute<{ id: string; registration: string; vehicle: string; tracked: number; down: number; stops: number }>(sql`
    select v.id, v.registration, v.manufacturer || ' ' || v.model as vehicle,
      coalesce(sum(extract(epoch from s.e - s.b)), 0)::float8 / 3600 as tracked,
      coalesce(sum(extract(epoch from s.e - s.b)) filter (where s.status <> 'operational'), 0)::float8 / 3600 as down,
      count(*) filter (where s.status <> 'operational')::int as stops
    from vehicles v
    join lateral (
      select l.status, greatest(l.started_at, ${start}) as b, least(coalesce(l.ended_at, now()), ${end}) as e
      from vehicle_status_log l where l.vehicle_id = v.id
    ) s on s.e > s.b
    where v.archived_at is null ${department ? sql`and v.department_id = ${department}` : sql``}
    group by v.id order by down desc, v.registration`);
  return res.rows.map((r) => ({ ...r, percent: r.tracked ? Math.round((1 - r.down / r.tracked) * 1000) / 10 : 100 }));
}
