import { addMonths, daysBetween, type Day } from "./dates";

export type ReminderState = "ok" | "upcoming" | "due_soon" | "overdue";

export type Thresholds = {
  /** "Due soon" when this close. */
  warnKm: number;
  warnDays: number;
  /** "Upcoming" when this close. */
  upcomingKm: number;
  upcomingDays: number;
  /** An odometer reading older than this is outdated. */
  mileageStaleDays: number;
};

export type LastService = { date: Day; mileage: number | null; nextDate: Day | null; nextMileage: number | null };

export type ServiceDue = {
  state: ReminderState;
  dueDate: Day | null;
  dueMileage: number | null;
  daysLeft: number | null;
  kmLeft: number | null;
  /** True when a distance rule applies but the odometer reading is too old to trust the distance left. */
  mileageOutdated: boolean;
};

const RANK: Record<ReminderState, number> = { ok: 0, upcoming: 1, due_soon: 2, overdue: 3 };
export const worst = (a: ReminderState, b: ReminderState) => (RANK[a] >= RANK[b] ? a : b);
export const compareState = (a: ReminderState, b: ReminderState) => RANK[b] - RANK[a];

export function isMileageOutdated(mileageDate: Day | null, today: Day, staleDays: number) {
  return !mileageDate || daysBetween(mileageDate, today) > staleDays;
}

/** A document or service is still valid on its due date, and overdue from the day after. */
export function dateState(due: Day, today: Day, t: Thresholds): ReminderState {
  const left = daysBetween(today, due);
  if (left < 0) return "overdue";
  if (left <= t.warnDays) return "due_soon";
  return left <= t.upcomingDays ? "upcoming" : "ok";
}

/**
 * Works only with recorded odometer readings, never with estimates. An outdated reading can hide that a service
 * is due, but it can not wrongly report one: if the recorded reading is past the limit, the vehicle is past it.
 */
export function serviceDue(input: {
  last: LastService;
  intervalKm: number | null;
  intervalMonths: number | null;
  currentMileage: number;
  mileageDate: Day | null;
  today: Day;
  thresholds: Thresholds;
}): ServiceDue | null {
  const { last, intervalKm, intervalMonths, currentMileage, today, thresholds: t } = input;
  // What the workshop wrote on the last service wins over the general interval.
  const dueDate = last.nextDate ?? (intervalMonths ? addMonths(last.date, intervalMonths) : null);
  const dueMileage = last.nextMileage ?? (intervalKm && last.mileage !== null ? last.mileage + intervalKm : null);
  if (!dueDate && dueMileage === null) return null;

  let state: ReminderState = "ok";
  if (dueDate) state = worst(state, dateState(dueDate, today, t));
  const kmLeft = dueMileage === null ? null : dueMileage - currentMileage;
  if (kmLeft !== null) {
    state = worst(state, kmLeft < 0 ? "overdue" : kmLeft <= t.warnKm ? "due_soon" : kmLeft <= t.upcomingKm ? "upcoming" : "ok");
  }
  return {
    state, dueDate, dueMileage, kmLeft,
    daysLeft: dueDate ? daysBetween(today, dueDate) : null,
    mileageOutdated: dueMileage !== null && kmLeft! >= 0 && isMileageOutdated(input.mileageDate, today, t.mileageStaleDays),
  };
}
