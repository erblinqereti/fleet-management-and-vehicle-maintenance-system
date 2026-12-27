import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { ArrowDownRight, ArrowUpRight, CalendarDays, Car, CheckCircle2, CircleCheck, Gauge, OctagonAlert, Plus, TriangleAlert, Wallet, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { MaintenanceBadge, EmptyState, PageHeader, Plate, PriorityBadge, ReminderBadge, VehicleBadge } from "@/components/bits";
import { ColumnChart, RankChart, SplitChart } from "@/components/charts/charts";
import { dueText } from "@/components/due";
import { MileageDialog } from "@/components/mileage-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { LABELS, OPEN_MAINTENANCE_STATUSES } from "@/lib/constants";
import { addDays, addMonths, startOfMonth, startOfYear } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { getI18n, requireUser, vehicleScope, type CurrentUser } from "@/server/auth";
import { getFleetState, loadFleetState, type FleetState, type Reminder } from "@/server/queries/fleet";
import { listMaintenance, listProblems, listVehicles } from "@/server/queries/lists";
import { availability, between, costByMonth, costByServiceCategory, costByVehicle, costTotal, servicesByMonth, vehicleStatusCounts } from "@/server/queries/stats";
import { db } from "@/server/db";
import { maintenanceCategories, maintenanceRecords, problemReports, vehicles } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("Dashboard") }; }

function Stat({ label, value, note, icon: Icon, tone, href }: { label: string; value: string; note?: React.ReactNode; icon: LucideIcon; tone?: "good" | "warn" | "bad"; href: string }) {
  const tones = { good: "bg-good-soft text-good-ink", warn: "bg-warn-soft text-warn-ink", bad: "bg-bad-soft text-bad-ink" };
  return (
    <Link href={href} className="group rounded-xl border bg-card p-4 shadow-card transition-colors hover:border-line-strong">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] text-muted">{label}</p>
        <span className={cn("rounded-lg p-1.5", tone ? tones[tone] : "bg-primary-soft text-primary-ink")}><Icon className="size-4" aria-hidden /></span>
      </div>
      <p className="mt-1 text-[26px] leading-8 font-semibold tracking-tight text-navy">{value}</p>
      {note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}
    </Link>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  return can(user, "vehicles.viewAll") ? <FleetDashboard /> : <EmployeeDashboard user={user} />;
}

/** One line per vehicle, with everything that is wrong with it. */
function attention(state: FleetState, problems: { vehicleId: string; registration: string; vehicle: string; priority: "high" | "critical"; category: string }[], down: { id: string; registration: string; manufacturer: string; model: string }[]) {
  type Entry = { vehicleId: string; registration: string; vehicle: string; weight: number; overdue: Reminder[]; problems: typeof problems; down: boolean };
  const by = new Map<string, Entry>();
  const get = (v: { vehicleId: string; registration: string; vehicle: string }) => by.get(v.vehicleId) ?? by.set(v.vehicleId, { ...v, weight: 0, overdue: [], problems: [], down: false }).get(v.vehicleId)!;
  for (const r of state.reminders) if (r.state === "overdue") { const e = get({ vehicleId: r.vehicleId, registration: r.registration, vehicle: r.vehicle }); e.overdue.push(r); e.weight += r.kind === "expiry" ? 4 : 2; }
  for (const p of problems) { const e = get({ vehicleId: p.vehicleId, registration: p.registration, vehicle: p.vehicle }); e.problems.push(p); e.weight += p.priority === "critical" ? 10 : 5; }
  for (const v of down) { const e = get({ vehicleId: v.id, registration: v.registration, vehicle: `${v.manufacturer} ${v.model}` }); e.down = true; e.weight += 3; }
  return [...by.values()].sort((a, b) => b.weight - a.weight);
}

async function FleetDashboard() {
  const { t, f, timeZone } = await getI18n();
  const state = await getFleetState();
  const { today } = state;
  const monthStart = startOfMonth(today), yearStart = startOfYear(today), lastMonth = addMonths(monthStart, -1);
  const vehicleName = sql<string>`${vehicles.manufacturer} || ' ' || ${vehicles.model}`;

  const [counts, month, prevMonth, year, prevYear, months, byVehicle, byCategory, services, avail, statuses, planned, recent, problems, down] = await Promise.all([
    vehicleStatusCounts(), costTotal(between(monthStart, today)), costTotal(between(lastMonth, addMonths(today, -1))),
    costTotal(between(yearStart, today)), costTotal(between(addMonths(yearStart, -12), addMonths(today, -12))),
    costByMonth(today, 12), costByVehicle(between(yearStart, today), 7, true), costByServiceCategory(yearStart, today), servicesByMonth(today, 12), availability(addDays(today, -29), today, timeZone),
    db.select({ status: maintenanceRecords.status, n: sql<number>`count(*)` }).from(maintenanceRecords).where(sql`coalesce(${maintenanceRecords.serviceDate}, ${maintenanceRecords.scheduledDate}) >= ${yearStart}`).groupBy(maintenanceRecords.status),
    db.select({ m: maintenanceRecords, registration: vehicles.registration, vehicle: vehicleName, category: maintenanceCategories.name }).from(maintenanceRecords)
      .innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId)).innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId))
      .where(and(inArray(maintenanceRecords.status, [...OPEN_MAINTENANCE_STATUSES]), gte(maintenanceRecords.scheduledDate, addDays(today, -14)), lte(maintenanceRecords.scheduledDate, addDays(today, 45))))
      .orderBy(maintenanceRecords.scheduledDate, maintenanceRecords.scheduledTime).limit(6),
    listMaintenance({ status: "completed" }), db.select({ vehicleId: vehicles.id, registration: vehicles.registration, vehicle: vehicleName, priority: sql<"high" | "critical">`${problemReports.priority}`, category: problemReports.category })
      .from(problemReports).innerJoin(vehicles, eq(vehicles.id, problemReports.vehicleId)).where(and(inArray(problemReports.status, ["open", "in_review"]), inArray(problemReports.priority, ["high", "critical"]), isNull(vehicles.archivedAt))),
    db.select().from(vehicles).where(and(isNull(vehicles.archivedAt), eq(vehicles.status, "out_of_service"))),
  ]);

  if (!counts.total) {
    return (
      <>
        <PageHeader title={t("Dashboard")} />
        <Card><EmptyState icon={Car} title={t("Add your first vehicle")} text={t("Add vehicles one by one, or import your whole fleet from an Excel file.")}
          action={<div className="flex flex-wrap justify-center gap-2"><Button asChild><Link href="/vehicles/new"><Plus />{t("Add vehicle")}</Link></Button><Button asChild variant="secondary"><Link href="/vehicles/import">{t("Import from Excel")}</Link></Button></div>} /></Card>
      </>
    );
  }

  const urgent = attention(state, problems, down);
  const overdueVehicles = new Set(state.reminders.filter((r) => r.kind === "service" && r.state === "overdue").map((r) => r.vehicleId)).size;
  const tracked = avail.reduce((s, a) => s + a.tracked, 0), off = avail.reduce((s, a) => s + a.down, 0);
  const n = (s: string) => statuses.find((x) => x.status === s)?.n ?? 0;
  const change = (now: number, before: number, than: string) => {
    if (!before) return null;
    const p = Math.round((now / before - 1) * 100), Icon = p > 0 ? ArrowUpRight : ArrowDownRight;
    return <span className="inline-flex items-center gap-0.5"><Icon className={cn("size-3.5", p > 0 ? "text-bad-ink" : "text-good-ink")} aria-hidden />{f.percent(Math.abs(p))} {p > 0 ? t("more than {period}", { period: than }) : t("less than {period}", { period: than })}</span>;
  };

  return (
    <>
      <PageHeader title={t("Dashboard")} description={f.date(today)} actions={
        <><Button asChild variant="secondary"><Link href="/maintenance/new?mode=schedule"><CalendarDays />{t("Schedule")}</Link></Button><Button asChild><Link href="/maintenance/new"><Plus />{t("Log service")}</Link></Button></>} />

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <Stat label={t("Vehicles")} value={f.number(counts.total)} note={t("{n} out of service", { n: counts.out_of_service })} icon={Car} href="/vehicles" />
        <Stat label={t("Operational")} value={f.number(counts.operational)} note={t("{p} of the fleet", { p: f.percent(Math.round((counts.operational / counts.total) * 100)) })} icon={CircleCheck} tone="good" href="/vehicles?status=operational" />
        <Stat label={t("In maintenance")} value={f.number(counts.in_maintenance)} note={t("{n} services planned", { n: n("scheduled") + n("postponed") })} icon={Wrench} tone="warn" href="/vehicles?status=in_maintenance" />
        <Stat label={t("With overdue services")} value={f.number(overdueVehicles)} note={t("{n} vehicles need attention", { n: urgent.length })} icon={OctagonAlert} tone={overdueVehicles ? "bad" : "good"} href="/reminders?state=overdue" />
        <Stat label={t("Maintenance this month")} value={f.money(month.maintenance)} note={change(month.maintenance, prevMonth.maintenance, t("this time last month"))} icon={Wallet} href="/expenses" />
        <Stat label={t("Maintenance this year")} value={f.money(year.maintenance)} note={change(year.maintenance, prevYear.maintenance, t("this time last year"))} icon={Wallet} href="/expenses" />
        <Stat label={t("Availability, last 30 days")} value={tracked ? f.percent(Math.round((1 - off / tracked) * 1000) / 10) : "–"} note={t("{n} days off the road", { n: f.number(off / 24) })} icon={CheckCircle2} href="/reports?type=availability" />
        <Stat label={t("Outdated mileage")} value={f.number(state.outdated.length)} note={t("Readings that need updating")} icon={Gauge} tone={state.outdated.length ? "warn" : "good"} href="/reminders?state=mileage" />
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title={<span className="flex items-center gap-2"><TriangleAlert className="size-4 text-bad-ink" aria-hidden />{t("Attention required")}</span>} description={t("Overdue services, expired documents and serious problems")}
            action={urgent.length > 7 && <Link href="/reminders?state=overdue" className="text-[13px] font-medium text-primary-ink hover:underline">{t("View all {n}", { n: urgent.length })}</Link>} />
          {!urgent.length ? <EmptyState compact icon={CircleCheck} title={t("Everything is in order")} text={t("No overdue services, expired documents or serious problems.")} /> : (
            <ul className="border-t">
              {urgent.slice(0, 7).map((e) => (
                <li key={e.vehicleId} className="border-b last:border-0">
                  <Link href={`/vehicles/${e.vehicleId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 transition-colors hover:bg-hover/70">
                    <Plate>{e.registration}</Plate><span className="font-medium">{e.vehicle}</span>
                    <span className="w-full text-[13px] text-bad-ink sm:ml-auto sm:w-auto sm:max-w-[55%] sm:text-right">
                      {[...e.problems.map((p) => `${t(LABELS.problem[p.category as keyof typeof LABELS.problem])} (${t(LABELS.priority[p.priority])})`), ...e.overdue.map((r) => r.kind === "expiry" ? t("{document} expired", { document: t(r.label) }) : t("{service} overdue", { service: t(r.label) })), e.down && t("Out of service")].filter(Boolean).slice(0, 2).join(" · ")}
                      {e.overdue.length + e.problems.length > 2 && ` +${e.overdue.length + e.problems.length - 2}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={t("Upcoming services")} description={t("Scheduled appointments")} action={<Link href="/calendar" className="text-[13px] font-medium text-primary-ink hover:underline">{t("Open calendar")}</Link>} />
          {!planned.length ? <EmptyState compact icon={CalendarDays} title={t("No appointments planned")} action={<Button asChild size="sm" variant="secondary"><Link href="/maintenance/new?mode=schedule">{t("Schedule maintenance")}</Link></Button>} /> : (
            <ul className="border-t">
              {planned.map(({ m, registration, category }) => (
                <li key={m.id} className="border-b last:border-0">
                  <Link href={`/maintenance/${m.id}`} className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-hover/70">
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{t(category)}</span><span className={cn("text-[13px]", m.scheduledDate! < today && m.status !== "in_progress" ? "font-medium text-bad-ink" : "text-muted")}>{f.date(m.scheduledDate)}{m.scheduledTime && `, ${m.scheduledTime}`} · {registration}</span></span>
                    <MaintenanceBadge status={m.status} t={t} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <ColumnChart title={t("Monthly expenses")} description={t("Last 12 months")} unit="money" data={months.map((m) => ({ label: f.monthShort(m.month), full: f.month(m.month), maintenance: m.maintenance, other: m.other }))}
          series={[{ key: "maintenance", label: t("Maintenance"), color: 1 }, { key: "other", label: t("Fuel, insurance and other"), color: 2 }]} />
        <ColumnChart title={t("Services per month")} description={t("Completed in the last 12 months")} unit="number" data={services.map((m) => ({ label: f.monthShort(m.month), full: f.month(m.month), count: m.count }))} series={[{ key: "count", label: t("Services"), color: 1 }]} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <RankChart title={t("Maintenance cost by vehicle")} description={t("Highest this year")} unit="money" head={[t("Vehicle"), t("Cost")]} data={byVehicle.map((v) => ({ label: v.registration, note: `${v.manufacturer} ${v.model}`, value: v.total, href: `/vehicles/${v.vehicleId}?tab=expenses` }))} />
        <RankChart title={t("Maintenance cost by category")} description={t("This year")} unit="money" head={[t("Category"), t("Cost")]} data={byCategory.slice(0, 7).map((c) => ({ label: t(c.category), value: c.total }))} />
        <div className="grid gap-4 md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1">
          <SplitChart title={t("Vehicle status")} description={t("Right now")} head={[t("Status"), t("Vehicles")]} parts={[
            { label: t("Operational"), value: counts.operational, tone: "good", href: "/vehicles?status=operational" }, { label: t("In maintenance"), value: counts.in_maintenance, tone: "warn", href: "/vehicles?status=in_maintenance" }, { label: t("Out of service"), value: counts.out_of_service, tone: "bad", href: "/vehicles?status=out_of_service" }]} />
          <SplitChart title={t("Maintenance status")} description={t("This year")} head={[t("Status"), t("Records")]} parts={[
            { label: t("Completed"), value: n("completed"), tone: "good", href: "/maintenance?status=completed" }, { label: t("Scheduled"), value: n("scheduled"), tone: "info", href: "/maintenance?status=scheduled" }, { label: t("In progress"), value: n("in_progress"), tone: "warn", href: "/maintenance?status=in_progress" },
            { label: t("Postponed"), value: n("postponed"), tone: "bad", href: "/maintenance?status=postponed" }, { label: t("Cancelled"), value: n("cancelled"), tone: "neutral", href: "/maintenance?status=cancelled" }]} />
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader title={t("Recent maintenance")} action={<Link href="/maintenance?status=completed" className="text-[13px] font-medium text-primary-ink hover:underline">{t("View all")}</Link>} />
        {!recent.rows.length ? <EmptyState compact icon={Wrench} title={t("No completed services yet")} /> : (
          <ul className="border-t">
            {recent.rows.slice(0, 6).map(({ m, vehicle, category, provider }) => (
              <li key={m.id} className="border-b last:border-0">
                <Link href={`/maintenance/${m.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 transition-colors hover:bg-hover/70">
                  <span className="w-24 text-[13px] text-muted">{f.date(m.serviceDate)}</span><Plate>{vehicle.registration}</Plate><span className="font-medium">{t(category)}</span>
                  <span className="hidden text-muted md:block">{provider}</span><span className="ml-auto font-medium tabular-nums">{f.money(m.totalCost)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

async function EmployeeDashboard({ user }: { user: CurrentUser }) {
  const { t, f } = await getI18n();
  const [state, { rows }, problems] = await Promise.all([loadFleetState(vehicleScope(user)), listVehicles(user, {}, { all: true }), listProblems(user, {}, { limit: 5 })]);
  return (
    <>
      <PageHeader title={t("Hello, {name}", { name: user.name.split(" ")[0] })} description={t("Your vehicles and what they need")} actions={<Button asChild><Link href="/problems/new"><TriangleAlert />{t("Report a problem")}</Link></Button>} />
      {!rows.length && <Card><EmptyState icon={Car} title={t("No vehicle is assigned to you")} text={t("Ask your fleet manager to assign one. You can also scan the QR code in any vehicle to report its mileage or a problem.")} /></Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        {rows.map(({ v }) => {
          const mine = state.reminders.filter((r) => r.vehicleId === v.id && r.state !== "ok"), old = state.outdated.find((o) => o.vehicleId === v.id);
          return (
            <Card key={v.id} className="p-5">
              <div className="flex flex-wrap items-center gap-3"><Plate size="lg">{v.registration}</Plate><Link href={`/vehicles/${v.id}`} className="text-lg font-semibold text-navy hover:underline">{v.manufacturer} {v.model}</Link><span className="ml-auto"><VehicleBadge status={v.status} t={t} /></span></div>
              <p className="mt-4 text-2xl font-semibold tabular-nums">{f.km(v.currentMileage)}</p>
              <p className={cn("text-[13px]", old ? "font-medium text-warn-ink" : "text-muted")}>{old ? t("Please update the mileage. Last reading: {date}", { date: f.date(v.mileageDate) }) : t("Reading from {date}", { date: f.date(v.mileageDate) })}</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <MileageDialog vehicleId={v.id} current={v.currentMileage} today={state.today} trigger={<Button size="lg" variant={old ? "primary" : "secondary"}><Gauge />{t("Update mileage")}</Button>} />
                <Button asChild size="lg" variant="secondary"><Link href={`/problems/new?vehicle=${v.id}`}><TriangleAlert />{t("Report problem")}</Link></Button>
              </div>
              {mine.length > 0 && <ul className="mt-4 grid gap-2 border-t pt-3">{mine.map((r) => <li key={r.key} className="flex flex-wrap items-center gap-2"><ReminderBadge state={r.state} t={t} /><span className="font-medium">{t(r.label)}</span><span className="text-[13px] text-muted">{dueText(r, t, f)}</span></li>)}</ul>}
            </Card>
          );
        })}
      </div>
      {problems.rows.length > 0 && (
        <Card className="mt-4"><CardHeader title={t("Recent problem reports")} />
          <ul className="border-t">{problems.rows.map(({ p, vehicle }) => <li key={p.id} className="border-b last:border-0"><Link href={`/problems/${p.id}`} className="flex flex-wrap items-center gap-3 px-5 py-2.5 hover:bg-hover/70"><Plate>{vehicle.registration}</Plate><span className="font-medium">{t(LABELS.problem[p.category])}</span><PriorityBadge priority={p.priority} t={t} /><span className="ml-auto text-[13px] text-muted">{t(LABELS.problemStatus[p.status])}</span></Link></li>)}</ul>
        </Card>
      )}
    </>
  );
}
