import { cache } from "react";
import { and, eq, gte, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { OPEN_MAINTENANCE_STATUSES, OPEN_PROBLEM_STATUSES, type Priority } from "../../lib/constants";
import { addMonths, daysBetween, todayIn, type Day } from "../../lib/dates";
import { healthScore, type Health } from "../../lib/health";
import { compareState, dateState, isMileageOutdated, serviceDue, type ReminderState } from "../../lib/reminders";
import { db } from "../db";
import { documents, maintenanceCategories, maintenanceRecords, problemReports, serviceIntervals, vehicles } from "../schema";
import { getSettings } from "../settings";

export type Reminder = {
  key: string;
  vehicleId: string;
  registration: string;
  vehicle: string;
  kind: "service" | "expiry";
  /** English text, translated when shown. Document titles are shown as typed. */
  label: string;
  categoryId: string | null;
  state: ReminderState;
  dueDate: Day | null;
  dueMileage: number | null;
  daysLeft: number | null;
  kmLeft: number | null;
  mileageOutdated: boolean;
  /** An appointment that already covers this. */
  appointment: { id: string; date: Day | null } | null;
};

export type FleetState = {
  today: Day;
  reminders: Reminder[];
  health: Map<string, Health>;
  outdated: { vehicleId: string; registration: string; vehicle: string; mileage: number; mileageDate: Day | null; days: number | null }[];
  /** Services with an interval but no completed record to count from. */
  noHistory: Map<string, { categoryId: string; label: string }[]>;
};

const lastServices = (where?: SQL) => db
  .selectDistinctOn([maintenanceRecords.vehicleId, maintenanceRecords.categoryId], {
    vehicleId: maintenanceRecords.vehicleId, categoryId: maintenanceRecords.categoryId, date: maintenanceRecords.serviceDate,
    mileage: maintenanceRecords.mileage, nextDate: maintenanceRecords.nextServiceDate, nextMileage: maintenanceRecords.nextServiceMileage,
  })
  .from(maintenanceRecords)
  .where(and(eq(maintenanceRecords.status, "completed"), where))
  .orderBy(maintenanceRecords.vehicleId, maintenanceRecords.categoryId, sql`${maintenanceRecords.serviceDate} desc, ${maintenanceRecords.mileage} desc`);

/** Everything due, for the whole fleet or for the vehicles in `scope`. Computed from live data on each request. */
export async function loadFleetState(scope?: SQL): Promise<FleetState> {
  const s = await getSettings();
  const today = todayIn(s.timeZone);
  const fleet = await db.select().from(vehicles).where(and(isNull(vehicles.archivedAt), scope));
  const state: FleetState = { today, reminders: [], health: new Map(), outdated: [], noHistory: new Map() };
  if (!fleet.length) return state;
  const only = scope ? fleet.map((v) => v.id) : null;

  const [categories, intervals, last, open, docs, problems, repairs] = await Promise.all([
    db.select().from(maintenanceCategories),
    db.select().from(serviceIntervals),
    lastServices(only ? inArray(maintenanceRecords.vehicleId, only) : undefined),
    db.select({ id: maintenanceRecords.id, vehicleId: maintenanceRecords.vehicleId, categoryId: maintenanceRecords.categoryId, date: maintenanceRecords.scheduledDate })
      .from(maintenanceRecords).where(inArray(maintenanceRecords.status, [...OPEN_MAINTENANCE_STATUSES])).orderBy(maintenanceRecords.scheduledDate),
    db.select().from(documents).where(and(isNotNull(documents.expiresAt), only ? inArray(documents.vehicleId, only) : undefined)),
    db.select({ vehicleId: problemReports.vehicleId, priority: problemReports.priority }).from(problemReports)
      .where(inArray(problemReports.status, [...OPEN_PROBLEM_STATUSES, "converted"])),
    db.select({ vehicleId: maintenanceRecords.vehicleId, n: sql<number>`count(*)` }).from(maintenanceRecords)
      .innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId))
      .where(and(eq(maintenanceRecords.status, "completed"), eq(maintenanceCategories.isRepair, true), gte(maintenanceRecords.serviceDate, addMonths(today, -12))))
      .groupBy(maintenanceRecords.vehicleId),
  ]);

  const key = (vehicleId: string, other: string) => `${vehicleId}:${other}`;
  const lastBy = new Map(last.map((l) => [key(l.vehicleId, l.categoryId), l]));
  const openBy = new Map([...open].reverse().map((o) => [key(o.vehicleId, o.categoryId), o]));
  const defaults = new Map(intervals.filter((i) => !i.vehicleId).map((i) => [i.categoryId, i]));
  const overrides = new Map(intervals.filter((i) => i.vehicleId).map((i) => [key(i.vehicleId!, i.categoryId), i]));
  const docsBy = Map.groupBy(docs, (d) => d.vehicleId);
  const problemsBy = Map.groupBy(problems, (p) => p.vehicleId);
  const repairsBy = new Map(repairs.map((r) => [r.vehicleId, r.n]));

  for (const v of fleet) {
    const base = { vehicleId: v.id, registration: v.registration, vehicle: `${v.manufacturer} ${v.model}` };
    const mine: Reminder[] = [];

    for (const c of categories) {
      if (!c.active || (v.fuelType === "electric" && !c.appliesToElectric)) continue;
      const interval = overrides.get(key(v.id, c.id)) ?? defaults.get(c.id);
      if (overrides.has(key(v.id, c.id)) && !interval!.enabled) continue;
      const done = lastBy.get(key(v.id, c.id));
      const active = interval?.enabled ? interval : undefined;
      if (!done) {
        if (active && (active.intervalKm || active.intervalMonths)) {
          state.noHistory.set(v.id, [...(state.noHistory.get(v.id) ?? []), { categoryId: c.id, label: c.name }]);
        }
        continue;
      }
      const due = serviceDue({
        last: { date: done.date!, mileage: done.mileage, nextDate: done.nextDate, nextMileage: done.nextMileage },
        intervalKm: active?.intervalKm ?? null, intervalMonths: active?.intervalMonths ?? null,
        currentMileage: v.currentMileage, mileageDate: v.mileageDate, today, thresholds: s,
      });
      if (!due) continue;
      const appointment = openBy.get(key(v.id, c.id));
      mine.push({ ...base, ...due, key: key(v.id, c.id), kind: "service", label: c.name, categoryId: c.id, appointment: appointment ? { id: appointment.id, date: appointment.date } : null });
    }

    const expiry = (id: string, label: string, date: Day | null) => {
      if (!date) return;
      mine.push({
        ...base, key: key(v.id, id), kind: "expiry", label, categoryId: null, state: dateState(date, today, s), dueDate: date, dueMileage: null,
        daysLeft: daysBetween(today, date), kmLeft: null, mileageOutdated: false, appointment: null,
      });
    };
    expiry("insurance", "Insurance", v.insuranceExpiry);
    expiry("registration", "Registration", v.registrationExpiry);
    expiry("inspection", "Technical inspection", v.inspectionExpiry);
    // Insurance, registration and inspection papers update the vehicle dates above, so they are not listed twice.
    for (const d of docsBy.get(v.id) ?? []) {
      if (!["insurance", "registration", "inspection"].includes(d.type)) expiry(d.id, d.title, d.expiresAt);
    }

    const outdated = isMileageOutdated(v.mileageDate, today, s.mileageStaleDays);
    if (outdated) {
      state.outdated.push({ ...base, mileage: v.currentMileage, mileageDate: v.mileageDate, days: v.mileageDate ? daysBetween(v.mileageDate, today) : null });
    }
    const is = (kind: Reminder["kind"], st: ReminderState) => mine.filter((r) => r.kind === kind && r.state === st).length;
    state.health.set(v.id, healthScore({
      overdueServices: is("service", "overdue"), dueSoonServices: is("service", "due_soon"), expiredDocuments: is("expiry", "overdue"),
      openProblems: (problemsBy.get(v.id) ?? []).map((p) => p.priority as Priority), repairsLast12Months: repairsBy.get(v.id) ?? 0, mileageOutdated: outdated,
    }));
    state.reminders.push(...mine);
  }

  const urgency = (r: Reminder) => Math.min(r.daysLeft ?? Infinity, r.kmLeft === null ? Infinity : r.kmLeft / 50);
  state.reminders.sort((a, b) => compareState(a.state, b.state) || urgency(a) - urgency(b));
  state.outdated.sort((a, b) => (b.days ?? 1e9) - (a.days ?? 1e9));
  return state;
}

export const getFleetState = cache(() => loadFleetState());
