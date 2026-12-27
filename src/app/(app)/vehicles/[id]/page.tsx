import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { BellOff, Car, CalendarPlus, Gauge, Pencil, Plus, Printer, QrCode, TriangleAlert, Wrench } from "lucide-react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Badge, Details, EmptyState, LinkTabs, MaintenanceBadge, PageHeader, Plate, ReminderBadge, VehicleBadge } from "@/components/bits";
import { ColumnChart, RankChart } from "@/components/charts/charts";
import { DeleteMileage, ExpenseDialog, IntervalDialog, UploadDialog, VehicleMenu } from "@/components/dialogs";
import { dueText } from "@/components/due";
import { HealthCard } from "@/components/health";
import { ActivityList, CostTable, DocumentTable, ExpiryText, MaintenanceTable, ProblemTable } from "@/components/lists";
import { MileageDialog } from "@/components/mileage-dialog";
import { DataTable, Pagination } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { LABELS } from "@/lib/constants";
import { lastMonths, startOfYear } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { cn, isUuid, param } from "@/lib/utils";
import { getI18n, requireUser, vehicleScope } from "@/server/auth";
import { db } from "@/server/db";
import { loadFleetState } from "@/server/queries/fleet";
import { listActivity, listCosts, listDocuments, listMaintenance, listProblems, PAGE_SIZE, providerOptions } from "@/server/queries/lists";
import { between, costByMonth, costByType, costTotal } from "@/server/queries/stats";
import { costLedger, departments, maintenanceCategories, mileageLogs, serviceIntervals, users, vehicles } from "@/server/schema";
import { getSettings } from "@/server/settings";

const TABS = ["overview", "maintenance", "repairs", "upcoming", "mileage", "expenses", "documents", "activity"] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { overview: "Overview", maintenance: "Maintenance history", repairs: "Repairs", upcoming: "Upcoming", mileage: "Mileage", expenses: "Expenses", documents: "Documents", activity: "Activity" };

export default async function VehiclePage({ params, searchParams }: PageProps<"/vehicles/[id]">) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const [row] = await db.select({ v: vehicles, department: departments.name, driver: users.name }).from(vehicles)
    .leftJoin(departments, eq(departments.id, vehicles.departmentId)).leftJoin(users, eq(users.id, vehicles.driverId)).where(and(eq(vehicles.id, id), vehicleScope(user)));
  if (!row) notFound();
  const { v, department } = row, driver = row.driver ?? v.driverName;
  const staff = can(user, "vehicles.viewAll");
  const [{ t, f }, state, settings] = await Promise.all([getI18n(), loadFleetState(eq(vehicles.id, id)), getSettings()]);
  const { today } = state;
  const tabs = TABS.filter((x) => staff || ["overview", "maintenance", "upcoming", "mileage"].includes(x));
  const tab = tabs.find((x) => x === param(sp, "tab")) ?? "overview";
  const listParams = { page: sp.page, sort: sp.sort, dir: sp.dir };
  const due = state.reminders.filter((r) => r.state !== "ok"), outdated = state.outdated[0];
  const active = !v.archivedAt;

  return (
    <>
      <PageHeader back={{ href: "/vehicles", label: t("Vehicles") }}
        title={<span className="flex flex-wrap items-center gap-x-4 gap-y-2"><Plate size="lg">{v.registration}</Plate><span>{v.manufacturer} {v.model}</span>{v.archivedAt ? <Badge>{t("Archived")}</Badge> : <VehicleBadge status={v.status} t={t} />}</span>}
        actions={
          <>
            {active && <MileageDialog vehicleId={id} current={v.currentMileage} today={today} canCorrect={staff} trigger={<Button variant="secondary"><Gauge />{t("Update mileage")}</Button>} />}
            {!staff && <Button asChild><Link href={`/problems/new?vehicle=${id}`}><TriangleAlert />{t("Report a problem")}</Link></Button>}
            {staff && active && <Button asChild><Link href={`/maintenance/new?vehicle=${id}`}><Plus />{t("Log service")}</Link></Button>}
            {staff && <><Button asChild variant="secondary" size="icon" aria-label={t("Edit vehicle")} title={t("Edit vehicle")}><Link href={`/vehicles/${id}/edit`}><Pencil /></Link></Button>
              <Button asChild variant="secondary" size="icon" aria-label={t("Print service history")} title={t("Print service history")}><Link href={`/vehicles/${id}/print`}><Printer /></Link></Button>
              <Button asChild variant="secondary" size="icon" aria-label={t("QR label")} title={t("QR label")}><Link href={`/vehicles/qr?ids=${id}`}><QrCode /></Link></Button>
              <VehicleMenu id={id} status={v.status} archived={!active} label={v.registration} /></>}
          </>} />
      <LinkTabs active={tab} tabs={tabs.map((x) => ({ id: x, label: t(LABEL[x]), href: x === "overview" ? `/vehicles/${id}` : `/vehicles/${id}?tab=${x}`, count: x === "upcoming" ? due.length : undefined }))} />
      {tab === "overview" && await renderOverview()}
      {tab === "maintenance" && await renderRecords()}
      {tab === "repairs" && await renderRecords(true)}
      {tab === "upcoming" && await renderUpcoming()}
      {tab === "mileage" && await renderMileage()}
      {tab === "expenses" && await renderExpenses()}
      {tab === "documents" && await renderDocuments()}
      {tab === "activity" && await renderActivity()}
    </>
  );

  async function renderOverview() {
    const [recent, costs, year] = staff ? await Promise.all([listMaintenance({}, { vehicleId: id }), costTotal(eq(costLedger.vehicleId, id)), costTotal(between(startOfYear(today), today, id))]) : [null, null, null];
    const health = state.health.get(id);
    return (
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="grid gap-4 lg:col-span-2">
          {costs && year && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {([[t("Mileage"), f.km(v.currentMileage), outdated ? t("Needs updating") : f.date(v.mileageDate), !!outdated], [t("Maintenance this year"), f.money(year.maintenance)], [t("Maintenance in total"), f.money(costs.maintenance)], [t("All expenses"), f.money(costs.total)]] as [string, string, string?, boolean?][]).map(([l, val, note, warn]) => (
                <Card key={l} className="p-4"><p className="text-[13px] text-muted">{l}</p><p className="mt-1 text-lg font-semibold tracking-tight text-navy tabular-nums">{val}</p>{note && <p className={cn("text-[13px]", warn ? "font-medium text-warn-ink" : "text-muted")}>{note}</p>}</Card>
              ))}
            </div>
          )}
          <Card>
            <CardHeader title={t("Needs attention")} action={<Link href={`/vehicles/${id}?tab=upcoming`} className="text-[13px] font-medium text-primary-ink hover:underline">{t("All intervals")}</Link>} />
            {!due.length ? <p className="border-t px-5 py-5 text-muted">{t("Nothing is due.")}</p> : <ul className="border-t">{due.slice(0, 6).map((r) => <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-5 py-2.5 last:border-0"><ReminderBadge state={r.state} t={t} /><span className="font-medium">{t(r.label)}</span><span className="text-[13px] text-muted sm:ml-auto">{dueText(r, t, f)}</span></li>)}</ul>}
          </Card>
          <Card>
            <CardHeader title={t("General information")} />
            <Details className="border-t px-5 py-4 xl:grid-cols-3" items={[
              [t("Manufacturer"), v.manufacturer], [t("Model"), v.model], [t("Production year"), v.year], [t("VIN / chassis number"), v.vin], [t("Category"), t(LABELS.vehicleCategory[v.category])], [t("Fuel"), t(LABELS.fuel[v.fuelType])],
              [t("Engine size"), v.engineSize], [t("Transmission"), v.transmission && t(LABELS.transmission[v.transmission])], [t("Department"), department && t(department)], [t("Driver"), driver],
              [t("Current mileage"), f.km(v.currentMileage)], [t("Previous mileage"), v.previousMileage !== null && f.km(v.previousMileage)],
              ...(staff ? [[t("Purchase date"), v.purchaseDate && f.date(v.purchaseDate)], [t("Purchase price"), v.purchasePrice !== null && f.money(v.purchasePrice)]] as [string, React.ReactNode][] : []),
            ]} />
            {v.notes && staff && <p className="border-t px-5 py-4 whitespace-pre-wrap text-muted">{v.notes}</p>}
          </Card>
          {recent && (
            <Card className="overflow-hidden"><CardHeader title={t("Latest maintenance")} action={<Link href={`/vehicles/${id}?tab=maintenance`} className="text-[13px] font-medium text-primary-ink hover:underline">{t("View all")}</Link>} />
              <MaintenanceTable rows={recent.rows.slice(0, 5)} {...{ t, f }} showVehicle={false} compact /></Card>
          )}
        </div>
        <div className="grid gap-4">
          <Card className="overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element -- private file behind sign-in */}
            {v.imageFileId ? <a href={`/api/files/${v.imageFileId}`} target="_blank" rel="noopener"><img src={`/api/files/${v.imageFileId}`} alt={`${v.manufacturer} ${v.model}`} className="aspect-4/3 w-full object-cover" /></a>
              : <div className="flex aspect-4/3 items-center justify-center bg-bg text-line-strong"><Car className="size-20" strokeWidth={1} aria-hidden /></div>}
          </Card>
          {health && <Card><CardHeader title={t("Health score")} description={t("Based on recorded information only")} /><HealthCard health={health} t={t} /></Card>}
          <Card>
            <CardHeader title={t("Expiry dates")} />
            <dl className="border-t px-5 py-2">{([["Insurance", v.insuranceExpiry], ["Registration", v.registrationExpiry], ["Technical inspection", v.inspectionExpiry]] as const).map(([l, d]) => <div key={l} className="flex justify-between py-1.5"><dt className="text-muted">{t(l)}</dt><dd><ExpiryText date={d} thresholds={settings} {...{ today, f }} /></dd></div>)}</dl>
          </Card>
        </div>
      </div>
    );
  }

  async function renderRecords(repair = false) {
    const { rows, total, cost: spent, page } = await listMaintenance(listParams, { vehicleId: id, repair: repair || undefined });
    // Employees see what was done and when, but no prices.
    const visible = staff ? rows : rows.map((r) => ({ ...r, m: { ...r.m, totalCost: 0 } }));
    return (
      <>
        <Card className="overflow-hidden">
          <CardHeader title={repair ? t("Repair history") : t("Maintenance history")} description={staff ? t("{n} records, {cost} in total", { n: total, cost: f.money(spent) }) : undefined} action={staff && active && <div className="flex gap-2"><Button asChild size="sm" variant="secondary"><Link href={`/maintenance/new?vehicle=${id}&mode=schedule`}><CalendarPlus />{t("Schedule")}</Link></Button><Button asChild size="sm"><Link href={`/maintenance/new?vehicle=${id}`}><Plus />{t("Log service")}</Link></Button></div>} />
          {staff ? <MaintenanceTable rows={visible} sp={sp} {...{ t, f }} showVehicle={false} /> : !visible.length ? <EmptyState compact icon={Wrench} title={t("No maintenance records")} /> : <ul className="border-t">{visible.map(({ m, category }) => <li key={m.id} className="flex flex-wrap items-center gap-3 border-b px-5 py-2.5 last:border-0"><span className="w-24 text-[13px] text-muted">{f.date(m.serviceDate ?? m.scheduledDate)}</span><span className="font-medium">{t(category)}</span><span className="ml-auto"><MaintenanceBadge status={m.status} t={t} /></span></li>)}</ul>}
          <Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
        </Card>
        {repair && (await renderProblems())}
      </>
    );
  }
  async function renderProblems() {
    const { rows } = await listProblems(user, {}, { vehicleId: id });
    return <Card className="mt-4 overflow-hidden"><CardHeader title={t("Problem reports")} action={active && <Button asChild size="sm" variant="secondary"><Link href={`/problems/new?vehicle=${id}`}><TriangleAlert />{t("Report a problem")}</Link></Button>} /><ProblemTable rows={rows} {...{ t, f }} showVehicle={false} empty={<EmptyState compact icon={TriangleAlert} title={t("No problems reported")} />} /></Card>;
  }

  async function renderUpcoming() {
    const [categories, intervals, planned] = await Promise.all([
      db.select().from(maintenanceCategories).where(eq(maintenanceCategories.active, true)).orderBy(asc(maintenanceCategories.sortOrder)),
      db.select().from(serviceIntervals).where(or(isNull(serviceIntervals.vehicleId), eq(serviceIntervals.vehicleId, id))),
      listMaintenance({}, { vehicleId: id, all: true }),
    ]);
    const open = planned.rows.filter(({ m }) => ["scheduled", "in_progress", "postponed"].includes(m.status)).reverse();
    const text = (km: number | null | undefined, months: number | null | undefined) => [km && f.km(km), months && t("{n} months", { n: months })].filter(Boolean).join(` ${t("or")} `) || t("none");
    const rows = categories.filter((c) => v.fuelType !== "electric" || c.appliesToElectric).map((c) => {
      const fleet = intervals.find((i) => !i.vehicleId && i.categoryId === c.id), own = intervals.find((i) => i.vehicleId && i.categoryId === c.id);
      return { c, own, mode: own ? (own.enabled ? "custom" as const : "off" as const) : "default" as const, fleet: text(fleet?.intervalKm, fleet?.intervalMonths), interval: own ? (own.enabled ? text(own.intervalKm, own.intervalMonths) : t("off")) : text(fleet?.intervalKm, fleet?.intervalMonths), reminder: state.reminders.find((r) => r.categoryId === c.id) };
    }).sort((a, b) => Number(!!b.reminder) - Number(!!a.reminder));
    const expiry = state.reminders.filter((r) => r.kind === "expiry");
    return (
      <div className="grid gap-4">
        {outdated && active && <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warn-soft px-5 py-3 text-warn-ink"><Gauge className="size-5" aria-hidden /><p className="flex-1"><strong className="font-semibold">{t("The mileage needs updating.")}</strong> {t("Last reading: {date}. Distances below may be too optimistic.", { date: f.date(v.mileageDate) })}</p><MileageDialog vehicleId={id} current={v.currentMileage} today={today} canCorrect={staff} trigger={<Button size="sm">{t("Update mileage")}</Button>} /></div>}
        {open.length > 0 && <Card><CardHeader title={t("Appointments")} /><ul className="border-t">{open.map(({ m, category, provider }) => {
          const line = <><span className="w-36 text-[13px] text-muted">{f.date(m.scheduledDate)}{m.scheduledTime && `, ${m.scheduledTime}`}</span><span className="font-medium">{t(category)}</span><span className="text-muted">{provider}</span><span className="ml-auto"><MaintenanceBadge status={m.status} t={t} /></span></>;
          return <li key={m.id} className="border-b last:border-0">{staff ? <Link href={`/maintenance/${m.id}`} className="flex flex-wrap items-center gap-3 px-5 py-2.5 hover:bg-hover/70">{line}</Link> : <div className="flex flex-wrap items-center gap-3 px-5 py-2.5">{line}</div>}</li>;
        })}</ul></Card>}
        {expiry.length > 0 && <Card><CardHeader title={t("Documents and inspections")} /><ul className="border-t">{expiry.map((r) => <li key={r.key} className="flex flex-wrap items-center gap-3 border-b px-5 py-2.5 last:border-0"><ReminderBadge state={r.state} t={t} /><span className="font-medium">{t(r.label)}</span><span className="ml-auto text-[13px] text-muted">{dueText(r, t, f)}</span></li>)}</ul></Card>}
        <Card className="overflow-hidden">
          <CardHeader title={t("Service intervals")} description={t("Counted from the last completed service. The earlier of distance and time applies.")} />
          <DataTable t={t} rows={rows} rowKey={(r) => r.c.id} empty={<EmptyState compact icon={BellOff} title={t("No categories")} />} columns={[
            { key: "name", header: t("Service"), cell: (r) => <span className="font-medium">{t(r.c.name)}</span> },
            { key: "state", header: t("Status"), cell: (r) => r.reminder ? <ReminderBadge state={r.reminder.state} t={t} /> : <span className="text-[13px] text-muted">{r.interval === t("none") || r.mode === "off" ? t("No reminder") : t("No service recorded yet")}</span> },
            { key: "due", header: t("Next service"), cell: (r) => r.reminder ? <>{r.reminder.dueMileage !== null && <span className="block tabular-nums">{f.km(r.reminder.dueMileage)}</span>}<span className="text-[13px] text-muted">{dueText(r.reminder, t, f)}</span></> : "–" },
            { key: "interval", header: t("Interval"), hide: "md", cell: (r) => <>{r.interval}{r.own && <Badge tone="info" className="ml-2">{t("Own")}</Badge>}</> },
            ...(staff ? [{ key: "edit", header: "", className: "w-12", cell: (r: (typeof rows)[number]) => <IntervalDialog vehicleId={id} categoryId={r.c.id} name={t(r.c.name)} mode={r.mode} km={r.own?.intervalKm ?? null} months={r.own?.intervalMonths ?? null} fleet={r.fleet} /> }] : []),
          ]} />
        </Card>
      </div>
    );
  }

  async function renderMileage() {
    const logs = await db.select({ l: mileageLogs, by: users.name }).from(mileageLogs).leftJoin(users, eq(users.id, mileageLogs.userId)).where(eq(mileageLogs.vehicleId, id)).orderBy(desc(mileageLogs.readingDate), desc(mileageLogs.createdAt)).limit(300);
    const rows = logs.map((x, i) => ({ ...x, driven: logs[i + 1] ? x.l.reading - logs[i + 1].l.reading : null }));
    const perMonth = new Map<string, number>();
    for (const r of rows) if (r.driven && r.driven > 0 && !r.l.isCorrection) perMonth.set(r.l.readingDate.slice(0, 7), (perMonth.get(r.l.readingDate.slice(0, 7)) ?? 0) + r.driven);
    return (
      <div className="grid gap-4">
        <ColumnChart title={t("Distance per month")} description={t("Kilometres between readings, counted in the month of the later reading")} unit="number" data={lastMonths(today, 12).map((m) => ({ label: f.monthShort(m), full: f.month(m), km: perMonth.get(m) ?? 0 }))} series={[{ key: "km", label: "km", color: 1 }]} />
        <Card className="overflow-hidden"><CardHeader title={t("Mileage history")} />
          <DataTable t={t} rows={rows} rowKey={(r) => r.l.id} empty={<EmptyState compact icon={Gauge} title={t("No readings")} />} columns={[
            { key: "date", header: t("Date"), cell: (r) => f.date(r.l.readingDate) }, { key: "reading", header: t("Reading"), right: true, cell: (r) => <span className="font-medium">{f.km(r.l.reading)}</span> },
            { key: "driven", header: t("Since previous"), right: true, cell: (r) => (r.driven === null ? "–" : f.km(r.driven)) }, { key: "source", header: t("Source"), cell: (r) => <>{t(LABELS.mileageSource[r.l.source])}{r.l.isCorrection && <Badge tone="warn" className="ml-2">{t("Correction")}</Badge>}</> },
            { key: "by", header: t("Entered by"), hide: "md", cell: (r) => r.by ?? "–" },
            ...(staff ? [{ key: "delete", header: "", className: "w-12", cell: (r: (typeof rows)[number]) => (r.l.maintenanceId || rows.length < 2 ? null : <DeleteMileage id={r.l.id} reading={f.km(r.l.reading)} />) }] : []),
          ]} /></Card>
      </div>
    );
  }

  async function renderExpenses() {
    const [{ rows, total, amount, page }, months, types, providers] = await Promise.all([listCosts(listParams, { vehicleId: id }), costByMonth(today, 12, id), costByType(eq(costLedger.vehicleId, id)), providerOptions()]);
    const own = [{ id, registration: v.registration, manufacturer: v.manufacturer, model: v.model, mileage: v.currentMileage, fuelType: v.fuelType }];
    return (
      <div className="grid gap-4">
        <div className="grid gap-4 xl:grid-cols-3">
          <ColumnChart className="xl:col-span-2" title={t("Monthly expenses")} description={t("Last 12 months")} unit="money" data={months.map((m) => ({ label: f.monthShort(m.month), full: f.month(m.month), maintenance: m.maintenance, other: m.other }))} series={[{ key: "maintenance", label: t("Maintenance"), color: 1 }, { key: "other", label: t("Fuel, insurance and other"), color: 2 }]} />
          <RankChart title={t("Expenses by type")} description={t("Since the vehicle was added")} unit="money" head={[t("Type"), t("Cost")]} data={types.map((x) => ({ label: t(LABELS.expense[x.category]), value: x.total }))} />
        </div>
        <Card className="overflow-hidden"><CardHeader title={t("Expense history")} description={t("{amount} in total", { amount: f.money(amount) })} action={active && <ExpenseDialog trigger={<Button size="sm"><Plus />{t("Add expense")}</Button>} vehicleId={id} providers={providers} today={today} />} />
          <CostTable rows={rows} sp={sp} {...{ t, f }} showVehicle={false} edit={{ vehicles: own, providers, today }} /><Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} /></Card>
      </div>
    );
  }
  async function renderDocuments() {
    const { rows } = await listDocuments(listParams, { vehicleId: id });
    return <Card className="overflow-hidden"><CardHeader title={t("Documents")} action={<UploadDialog vehicleId={id} />} /><DocumentTable rows={rows} sp={sp} {...{ t, f, today }} thresholds={settings} showVehicle={false} /></Card>;
  }
  async function renderActivity() {
    const { rows, total, page } = await listActivity(listParams, { vehicleId: id });
    return <Card><CardHeader title={t("Activity timeline")} /><div className="border-t"><ActivityList rows={rows} {...{ t, f }} /></div><Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} /></Card>;
  }
}
