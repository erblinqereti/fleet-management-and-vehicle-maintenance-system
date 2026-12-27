import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { Badge, MaintenanceBadge, PageHeader, Plate } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { addDays, addMonths, endOfMonth, isDay, startOfMonth, startOfWeek } from "@/lib/dates";
import { WEEKDAYS } from "@/lib/format";
import { cn, param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { getFleetState } from "@/server/queries/fleet";
import { vehicleStatusCounts } from "@/server/queries/stats";
import { maintenanceCategories, maintenanceRecords, providers, vehicles } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("Calendar") }; }

type Entry = { key: string; href: string; day: string; time: string | null; title: string; registration: string; tone: "info" | "warn" | "good" | "bad" | "neutral"; deadline: boolean; provider?: string | null; phone?: string | null; status?: (typeof maintenanceRecords.$inferSelect)["status"] };
const TONE = { info: "bg-primary-soft text-primary-ink", warn: "bg-warn-soft text-warn-ink", good: "bg-good-soft text-good-ink", bad: "bg-bad-soft text-bad-ink", neutral: "bg-hover text-muted line-through" };
const STATUS_TONE = { scheduled: "info", in_progress: "warn", postponed: "warn", completed: "good", cancelled: "neutral" } as const;

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  await requireUser("maintenance.manage");
  const sp = await searchParams;
  const [{ t, f, locale }, state, counts] = await Promise.all([getI18n(), getFleetState(), vehicleStatusCounts()]);
  const { today } = state, week = param(sp, "view") === "week", asked = param(sp, "date"), date = isDay(asked) ? asked : today;
  const first = startOfWeek(week ? date : startOfMonth(date)), last = week ? addDays(first, 6) : addDays(startOfWeek(endOfMonth(date)), 6);
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);

  const records = await db.select({ m: maintenanceRecords, registration: vehicles.registration, category: maintenanceCategories.name, provider: providers.name, phone: providers.phone }).from(maintenanceRecords)
    .innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId)).innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId)).leftJoin(providers, eq(providers.id, maintenanceRecords.providerId))
    .where(and(isNull(vehicles.archivedAt), or(and(eq(maintenanceRecords.status, "completed"), gte(maintenanceRecords.serviceDate, first), lte(maintenanceRecords.serviceDate, last)),
      and(inArray(maintenanceRecords.status, ["scheduled", "in_progress", "postponed", "cancelled"]), gte(maintenanceRecords.scheduledDate, first), lte(maintenanceRecords.scheduledDate, last)))))
    .orderBy(maintenanceRecords.scheduledTime);
  const entries: Entry[] = [
    ...records.map(({ m, registration, category, provider, phone }): Entry => ({ key: m.id, href: `/maintenance/${m.id}`, day: m.status === "completed" ? m.serviceDate! : m.scheduledDate!, time: m.status === "completed" ? null : m.scheduledTime, title: t(category), registration, tone: STATUS_TONE[m.status], deadline: false, provider, phone, status: m.status })),
    ...state.reminders.filter((r) => r.dueDate && r.dueDate >= first && r.dueDate <= last && !r.appointment).map((r): Entry => ({ key: r.key, href: `/vehicles/${r.vehicleId}?tab=upcoming`, day: r.dueDate!, time: null, title: t(r.label), registration: r.registration, tone: r.dueDate! < today ? "bad" : "neutral", deadline: true })),
  ];
  // Planned work first, then deadlines, then what is already done.
  const rank = (e: Entry) => (e.deadline ? 1 : e.tone === "good" || e.tone === "neutral" ? 2 : 0);
  const byDay = Map.groupBy(entries.sort((a, b) => rank(a) - rank(b)), (e) => e.day);
  const link = (d: string, v = week ? "week" : "month") => `?view=${v}&date=${d}`;
  const title = week ? `${f.date(first)} – ${f.date(last)}` : f.month(date);
  const agenda = days.filter((d) => byDay.has(d) && (week || (d >= startOfMonth(date) && d <= endOfMonth(date))));
  const max = week ? 30 : 3;

  const chip = (e: Entry) => (
    <Link key={e.key} href={e.href} title={`${e.registration} · ${e.title}${e.provider ? ` · ${e.provider}` : ""}`} className={cn("block truncate rounded-md px-1.5 py-0.5 text-[12px] leading-5 hover:opacity-80", e.deadline ? cn("border border-dashed no-underline", e.tone === "bad" ? "border-bad/60 text-bad-ink" : "border-line-strong text-muted") : TONE[e.tone])}>
      {e.time && <span className="tabular-nums">{e.time} </span>}<span className="font-medium">{e.registration}</span> {e.title}
    </Link>);

  return (
    <>
      <PageHeader title={t("Calendar")} description={t("{a} of {b} vehicles available today", { a: counts.operational, b: counts.total })} actions={<Button asChild><Link href="/maintenance/new?mode=schedule"><CalendarPlus />{t("Schedule maintenance")}</Link></Button>} />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <Button asChild variant="secondary" size="icon"><Link scroll={false} aria-label={t("Previous")} href={link(week ? addDays(first, -7) : addMonths(startOfMonth(date), -1))}><ChevronLeft /></Link></Button>
          <Button asChild variant="secondary" size="icon"><Link scroll={false} aria-label={t("Next")} href={link(week ? addDays(first, 7) : addMonths(startOfMonth(date), 1))}><ChevronRight /></Link></Button>
          <Button asChild variant="secondary"><Link scroll={false} href={link(today)}>{t("Today")}</Link></Button>
          <h2 className="px-2 text-lg font-semibold text-navy">{title}</h2>
          <div className="ml-auto flex rounded-lg border p-0.5">{(["month", "week"] as const).map((x) => <Link key={x} scroll={false} href={link(date, x)} aria-current={(x === "week") === week || undefined} className={cn("rounded-md px-3 py-1 font-medium", (x === "week") === week ? "bg-primary-soft text-primary-ink" : "text-muted hover:text-ink")}>{x === "month" ? t("Month") : t("Week")}</Link>)}</div>
        </div>
        <div className="hidden md:block">
          <div className="grid grid-cols-7 border-b bg-bg/70 text-[13px] text-muted">{WEEKDAYS[locale].map((d) => <div key={d} className="px-2.5 py-1.5">{d}</div>)}</div>
          <div className="grid grid-cols-7 [&>*]:border-r [&>*]:border-b [&>*:nth-child(7n)]:border-r-0">
            {days.map((d) => {
              const list = byDay.get(d) ?? [], outside = !week && d.slice(0, 7) !== date.slice(0, 7);
              return (
                <div key={d} className={cn("group flex min-w-0 flex-col gap-1 p-1.5", week ? "min-h-80" : "min-h-32", outside && "bg-bg/60")}>
                  <div className="flex items-center justify-between"><span className={cn("flex size-6 items-center justify-center rounded-full text-[13px] tabular-nums", d === today ? "bg-primary font-semibold text-white" : outside && "text-muted/70")}>{Number(d.slice(8))}</span>
                    <Link href={`/maintenance/new?mode=schedule&date=${d}`} aria-label={t("Schedule on {date}", { date: f.date(d) })} className="rounded p-0.5 text-muted opacity-0 group-hover:opacity-100 hover:bg-hover focus-visible:opacity-100"><Plus className="size-4" /></Link></div>
                  {list.slice(0, max).map(chip)}
                  {list.length > max && <Link scroll={false} href={link(d, "week")} className="px-1.5 text-[12px] font-medium text-primary-ink hover:underline">{t("{n} more", { n: list.length - max })}</Link>}
                </div>);
            })}
          </div>
        </div>
        <div className="md:hidden">{!agenda.length ? <p className="p-8 text-center text-muted">{t("Nothing planned in this period.")}</p> : agenda.map((d) => <div key={d} className="border-b px-4 py-3 last:border-0"><p className={cn("mb-1.5 text-[13px] font-medium", d === today ? "text-primary-ink" : "text-muted")}>{f.date(d)}</p><div className="grid gap-1.5 [&_a]:py-1.5 [&_a]:text-[13px]">{byDay.get(d)!.map(chip)}</div></div>)}</div>
        <ul className="flex flex-wrap gap-2 px-4 py-3">{([["info", "Scheduled"], ["warn", "In progress or postponed"], ["good", "Completed"]] as const).map(([tone, l]) => <li key={l}><Badge tone={tone}>{t(l)}</Badge></li>)}<li className="rounded-md border border-dashed border-line-strong px-2 text-[13px] leading-6 text-muted">{t("Deadline without appointment")}</li></ul>
      </Card>
      <Card className="mt-4"><CardHeader title={t("Appointments in this period")} />
        {!records.some((r) => r.m.status !== "completed") ? <p className="border-t px-5 py-5 text-muted">{t("Nothing planned in this period.")}</p> : <ul className="border-t">{entries.filter((e) => e.status && e.status !== "completed").sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? "")).map((e) => (
          <li key={e.key} className="border-b last:border-0"><Link href={e.href} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 hover:bg-hover/70"><span className="w-36 text-[13px] text-muted">{f.date(e.day)}{e.time && `, ${e.time}`}</span><Plate>{e.registration}</Plate><span className="font-medium">{e.title}</span><span className="text-muted">{[e.provider, e.phone].filter(Boolean).join(" · ")}</span><span className="ml-auto"><MaintenanceBadge status={e.status!} t={t} /></span></Link></li>))}</ul>}
      </Card>
    </>
  );
}
