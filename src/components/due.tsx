import type { Formatter } from "@/lib/format";
import type { T } from "@/lib/i18n";
import type { Reminder } from "@/server/queries/fleet";

/** "in 12 days", "today", "8 days ago" */
export function daysText(n: number, t: T) {
  if (n === 0) return t("today");
  if (n < 0) return n === -1 ? t("1 day ago") : t("{n} days ago", { n: -n });
  return n === 1 ? t("in 1 day") : t("in {n} days", { n });
}
export function dueText(r: Pick<Reminder, "dueDate" | "daysLeft" | "dueMileage" | "kmLeft">, t: T, f: Formatter) {
  return [
    r.kmLeft !== null && (r.kmLeft < 0 ? t("{km} past the limit", { km: f.km(-r.kmLeft) }) : t("{km} left", { km: f.km(r.kmLeft) })),
    r.daysLeft !== null && `${f.date(r.dueDate)} (${daysText(r.daysLeft, t)})`,
  ].filter(Boolean).join(" · ");
}
