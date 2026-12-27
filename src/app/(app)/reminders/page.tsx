import { BellRing, CalendarPlus, CircleCheck, Gauge } from "lucide-react";
import Link from "next/link";
import { EmptyState, LinkTabs, PageHeader, Plate, ReminderBadge } from "@/components/bits";
import { daysText, dueText } from "@/components/due";
import { FilterBar } from "@/components/filter-bar";
import { MileageDialog } from "@/components/mileage-dialog";
import { DataTable, Pagination } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { can } from "@/lib/permissions";
import { param, registrationKey } from "@/lib/utils";
import { getI18n, requireUser, vehicleScope } from "@/server/auth";
import { getFleetState, loadFleetState } from "@/server/queries/fleet";
import { PAGE_SIZE } from "@/server/queries/lists";
import { getSettings } from "@/server/settings";

export async function generateMetadata() { return { title: (await getI18n()).t("Reminders") }; }
const TABS = ["overdue", "due_soon", "upcoming", "mileage"] as const;

export default async function RemindersPage({ searchParams }: PageProps<"/reminders">) {
  const user = await requireUser();
  const sp = await searchParams, manage = can(user, "maintenance.manage");
  const [{ t, f }, state, settings] = await Promise.all([getI18n(), manage ? getFleetState() : loadFleetState(vehicleScope(user)), getSettings()]);
  const count = (s: string) => state.reminders.filter((r) => r.state === s).length;
  const tab = TABS.find((x) => x === param(sp, "state")) ?? TABS.slice(0, 3).find((x) => count(x)) ?? "overdue";
  const q = param(sp, "q")?.toLowerCase(), kind = param(sp, "kind"), page = Math.max(1, Number(param(sp, "page")) || 1);
  const matches = (r: { registration: string; vehicle: string }, label = "") => !q || `${r.registration} ${registrationKey(r.registration)} ${r.vehicle} ${t(label)}`.toLowerCase().includes(q);
  const list = state.reminders.filter((r) => r.state === tab && (!kind || r.kind === kind) && matches(r, r.label)), old = state.outdated.filter((o) => matches(o));
  const slice = <X,>(rows: X[]) => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <>
      <PageHeader title={t("Reminders")} description={t("Due soon means within {km} or {days} days.", { km: f.km(settings.warnKm), days: settings.warnDays })} />
      <LinkTabs active={tab} tabs={[
        { id: "overdue", label: t("Overdue"), href: "?state=overdue", count: count("overdue") }, { id: "due_soon", label: t("Due soon"), href: "?state=due_soon", count: count("due_soon") },
        { id: "upcoming", label: t("Upcoming"), href: "?state=upcoming", count: count("upcoming") }, { id: "mileage", label: t("Mileage to update"), href: "?state=mileage", count: state.outdated.length }]} />
      <Card className="overflow-hidden">
        <FilterBar keep={["state"]} search={t("Vehicle or service")} filters={tab === "mileage" ? [] : [{ key: "kind", label: t("Services and documents"), options: [{ value: "service", label: t("Services") }, { value: "expiry", label: t("Documents and inspections") }] }]} />
        {tab === "mileage" ? (
          <>
            <p className="border-t px-5 py-3 text-muted">{t("No reading for more than {n} days. Distance-based reminders use the last recorded reading, never an estimate, so these vehicles may be closer to a service than shown.", { n: settings.mileageStaleDays })}</p>
            <DataTable t={t} rows={slice(old)} rowKey={(r) => r.vehicleId} empty={<EmptyState icon={CircleCheck} title={t("All readings are up to date")} />} columns={[
              { key: "vehicle", header: t("Vehicle"), cell: (r) => <Link href={`/vehicles/${r.vehicleId}`} className="flex flex-wrap items-center gap-2.5"><Plate>{r.registration}</Plate><span className="font-medium">{r.vehicle}</span></Link> },
              { key: "mileage", header: t("Last reading"), right: true, cell: (r) => f.km(r.mileage) }, { key: "date", header: t("Date"), hide: "sm", cell: (r) => r.mileageDate ? <>{f.date(r.mileageDate)} <span className="text-[13px] text-warn-ink">({daysText(-r.days!, t)})</span></> : "–" },
              { key: "action", header: "", right: true, cell: (r) => <MileageDialog vehicleId={r.vehicleId} current={r.mileage} today={state.today} canCorrect={manage} trigger={<Button size="sm" variant="secondary"><Gauge />{t("Update")}</Button>} /> }]} />
          </>
        ) : (
          <DataTable t={t} rows={slice(list)} rowKey={(r) => r.key} empty={<EmptyState icon={tab === "overdue" ? CircleCheck : BellRing} title={tab === "overdue" ? t("Nothing is overdue") : t("Nothing here right now")} />} columns={[
            { key: "vehicle", header: t("Vehicle"), cell: (r) => <Link href={`/vehicles/${r.vehicleId}?tab=upcoming`} className="flex flex-wrap items-center gap-2.5"><Plate>{r.registration}</Plate><span className="font-medium">{r.vehicle}</span></Link> },
            { key: "service", header: t("Due"), cell: (r) => <><span className="font-medium">{t(r.label)}</span><span className="block text-[13px] text-muted">{dueText(r, t, f)}</span>{r.mileageOutdated && <span className="block text-[13px] text-warn-ink">{t("Mileage needs updating")}</span>}</> },
            { key: "state", header: t("Status"), hide: "sm", cell: (r) => <ReminderBadge state={r.state} t={t} /> },
            ...(manage ? [{ key: "action", header: "", right: true, cell: (r: (typeof list)[number]) => r.kind === "service"
              ? r.appointment ? <Link href={`/maintenance/${r.appointment.id}`} className="text-[13px] font-medium text-primary-ink hover:underline">{t("Scheduled for {date}", { date: f.date(r.appointment.date) })}</Link> : <Button asChild size="sm" variant="secondary"><Link href={`/maintenance/new?mode=schedule&vehicle=${r.vehicleId}&category=${r.categoryId}`}><CalendarPlus />{t("Schedule")}</Link></Button>
              : <Button asChild size="sm" variant="secondary"><Link href={`/vehicles/${r.vehicleId}?tab=documents`}>{t("Upload renewal")}</Link></Button> }] : [])]} />
        )}
        <Pagination page={page} total={tab === "mileage" ? old.length : list.length} size={PAGE_SIZE} sp={sp} t={t} />
      </Card>
    </>
  );
}
