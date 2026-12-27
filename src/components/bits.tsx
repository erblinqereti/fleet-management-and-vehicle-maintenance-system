import Link from "next/link";
import { CircleCheck, CircleDot, Clock, OctagonAlert, TriangleAlert, Wrench, type LucideIcon } from "lucide-react";
import type { MaintenanceStatus, Priority, ProblemStatus, VehicleStatus } from "@/lib/constants";
import { LABELS } from "@/lib/constants";
import type { T } from "@/lib/i18n";
import type { ReminderState } from "@/lib/reminders";
import { cn } from "@/lib/utils";

export type Tone = "good" | "warn" | "bad" | "info" | "neutral";
const TONES: Record<Tone, string> = {
  good: "bg-good-soft text-good-ink", warn: "bg-warn-soft text-warn-ink", bad: "bg-bad-soft text-bad-ink", info: "bg-primary-soft text-primary-ink", neutral: "bg-hover text-muted",
};
export function Badge({ tone = "neutral", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap", TONES[tone], className)}>{Icon && <Icon className="size-3.5" aria-hidden />}{children}</span>;
}

const REMINDER: Record<ReminderState, [Tone, LucideIcon]> = { ok: ["good", CircleCheck], upcoming: ["info", Clock], due_soon: ["warn", TriangleAlert], overdue: ["bad", OctagonAlert] };
const MAINTENANCE: Record<MaintenanceStatus, [Tone, LucideIcon]> = { scheduled: ["info", Clock], in_progress: ["warn", Wrench], postponed: ["warn", Clock], completed: ["good", CircleCheck], cancelled: ["neutral", CircleDot] };
const VEHICLE: Record<VehicleStatus, [Tone, LucideIcon]> = { operational: ["good", CircleCheck], in_maintenance: ["warn", Wrench], out_of_service: ["bad", OctagonAlert] };
const PRIORITY: Record<Priority, Tone> = { low: "neutral", medium: "info", high: "warn", critical: "bad" };
const PROBLEM: Record<ProblemStatus, Tone> = { open: "bad", in_review: "warn", converted: "info", resolved: "good", dismissed: "neutral" };

export const ReminderBadge = ({ state, t }: { state: ReminderState; t: T }) => <Badge tone={REMINDER[state][0]} icon={REMINDER[state][1]}>{t(LABELS.reminder[state])}</Badge>;
export const MaintenanceBadge = ({ status, t }: { status: MaintenanceStatus; t: T }) => <Badge tone={MAINTENANCE[status][0]} icon={MAINTENANCE[status][1]}>{t(LABELS.maintenanceStatus[status])}</Badge>;
export const VehicleBadge = ({ status, t }: { status: VehicleStatus; t: T }) => <Badge tone={VEHICLE[status][0]} icon={VEHICLE[status][1]}>{t(LABELS.vehicleStatus[status])}</Badge>;
export const PriorityBadge = ({ priority, t }: { priority: Priority; t: T }) => <Badge tone={PRIORITY[priority]} icon={priority === "critical" ? OctagonAlert : undefined}>{t(LABELS.priority[priority])}</Badge>;
export const ProblemBadge = ({ status, t }: { status: ProblemStatus; t: T }) => <Badge tone={PROBLEM[status]}>{t(LABELS.problemStatus[status])}</Badge>;

/** The registration number drawn as a number plate: the one thing people recognise a vehicle by. */
export function Plate({ children, size = "sm", className }: { children: string; size?: "sm" | "lg"; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit items-stretch overflow-hidden rounded-[5px] border border-[#8b99b3] bg-white font-semibold text-[#14233b] tabular-nums whitespace-nowrap",
      size === "lg" ? "text-xl leading-9 tracking-wide" : "text-[13px] leading-6 tracking-[0.02em]", className)}>
      <span className={cn("bg-primary dark:bg-[#155eef]", size === "lg" ? "w-3.5" : "w-1.5")} aria-hidden />
      <span className={size === "lg" ? "px-3" : "px-1.5"}>{children}</span>
    </span>
  );
}

export function PageHeader({ title, description, actions, back }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back && <Link href={back.href} className="mb-1 inline-block text-[13px] font-medium text-primary-ink hover:underline">← {back.label}</Link>}
        <h1 className="text-2xl font-semibold tracking-tight text-navy">{title}</h1>
        {description && <p className="mt-0.5 text-muted">{description}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({ icon: Icon, title, text, action, compact }: { icon: LucideIcon; title: string; text?: string; action?: React.ReactNode; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center px-6 text-center", compact ? "py-8" : "py-14")}>
      <span className="mb-3 rounded-full bg-primary-soft p-3 text-primary-ink"><Icon className="size-5" aria-hidden /></span>
      <p className="font-medium text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Label/value pairs. Empty values show a dash, so a missing entry is visible. */
export function Details({ items, className }: { items: [label: string, value: React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-8 gap-y-3.5 sm:grid-cols-2", className)}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0"><dt className="text-[13px] text-muted">{label}</dt><dd className="font-medium break-words">{value || "–"}</dd></div>
      ))}
    </dl>
  );
}

/** Link-based tabs: every tab has its own address and works without JavaScript. */
export function LinkTabs({ tabs, active }: { tabs: { id: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <nav className="no-print -mx-4 mb-5 overflow-x-auto border-b px-4 md:mx-0 md:px-0 [scrollbar-width:none]">
      <ul className="flex gap-1">
        {tabs.map((tab) => (
          <li key={tab.id}>
            <Link href={tab.href} scroll={false} aria-current={tab.id === active ? "page" : undefined}
              className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 font-medium whitespace-nowrap transition-colors", tab.id === active ? "border-primary text-primary-ink" : "border-transparent text-muted hover:text-ink")}>
              {tab.label}
              {!!tab.count && <span className="rounded-md bg-hover px-1.5 text-[12px] text-muted tabular-nums">{tab.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
