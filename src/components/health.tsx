import type { Health } from "@/lib/health";
import type { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const INK = { good: "text-good-ink", fair: "text-warn-ink", poor: "text-bad-ink" }, FILL = { good: "bg-good", fair: "bg-warn", poor: "bg-bad" };
export function HealthPill({ health }: { health?: Health }) {
  if (!health) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex items-center gap-2 text-[13px] font-medium tabular-nums">
      <span className="h-1.5 w-10 overflow-hidden rounded-full bg-line"><span className={cn("block h-full rounded-full", FILL[health.grade])} style={{ width: `${health.score}%` }} /></span>
      <span className={cn("w-6 text-right", INK[health.grade])}>{health.score}</span>
    </span>
  );
}

/** The score with every deduction, so nobody has to guess where it comes from. */
export function HealthCard({ health, t }: { health: Health; t: T }) {
  return (
    <div className="px-5 pb-5">
      <p className="flex items-baseline gap-2"><span className={cn("text-4xl font-semibold tracking-tight", INK[health.grade])}>{health.score}</span><span className="text-muted">/ 100 · {t(health.grade === "good" ? "Good" : health.grade === "fair" ? "Needs care" : "Poor")}</span></p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-hover"><div className={cn("h-full rounded-full", FILL[health.grade])} style={{ width: `${health.score}%` }} /></div>
      {health.factors.length ? (
        <ul className="mt-4 grid gap-1.5 text-[13px]">{health.factors.map((x) => <li key={x.label} className="flex justify-between gap-3"><span>{t(x.label)}{x.count > 1 && ` (${x.count})`}</span><span className="text-muted tabular-nums">−{x.points}</span></li>)}</ul>
      ) : <p className="mt-3 text-[13px] text-muted">{t("Nothing overdue, expired or reported.")}</p>}
    </div>
  );
}
