/** Business dates are plain "YYYY-MM-DD" strings, so no time zone can shift a due date by a day. */
export type Day = string;

const toUtc = (d: Day) => new Date(d + "T00:00:00Z");
const toDay = (d: Date): Day => d.toISOString().slice(0, 10);

export function todayIn(timeZone: string, now = new Date()): Day {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const isDay = (s: unknown): s is Day =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toUtc(s).getTime()) && toDay(toUtc(s)) === s;

export function addDays(d: Day, n: number): Day {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return toDay(x);
}

/** Jan 31 + 1 month is the last day of February, not early March. */
export function addMonths(d: Day, n: number): Day {
  const x = toUtc(d);
  const wanted = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(wanted, last));
  return toDay(x);
}

export const daysBetween = (from: Day, to: Day) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
export const startOfMonth = (d: Day): Day => d.slice(0, 8) + "01";
export const endOfMonth = (d: Day): Day => addDays(addMonths(startOfMonth(d), 1), -1);
export const startOfYear = (d: Day): Day => d.slice(0, 5) + "01-01";
/** Weeks start on Monday. */
export const startOfWeek = (d: Day): Day => addDays(d, -((toUtc(d).getUTCDay() + 6) % 7));
export const weekday = (d: Day) => (toUtc(d).getUTCDay() + 6) % 7;

/** The `count` months ending with the month of `d`, as "YYYY-MM". */
export function lastMonths(d: Day, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addMonths(startOfMonth(d), i - count + 1).slice(0, 7));
}
