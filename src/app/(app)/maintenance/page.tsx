import { CalendarPlus, Download, Plus, Wrench } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/bits";
import { FilterBar } from "@/components/filter-bar";
import { MaintenanceTable } from "@/components/lists";
import { Pagination, withParams } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LABELS, MAINTENANCE_STATUSES } from "@/lib/constants";
import { getI18n, requireUser } from "@/server/auth";
import { categoryOptions, listMaintenance, PAGE_SIZE, providerOptions } from "@/server/queries/lists";

export async function generateMetadata() { return { title: (await getI18n()).t("Maintenance") }; }
export default async function MaintenancePage({ searchParams }: PageProps<"/maintenance">) {
  await requireUser("maintenance.manage");
  const sp = await searchParams;
  const [{ t, f }, { rows, total, cost, page }, categories, providers] = await Promise.all([getI18n(), listMaintenance(sp), categoryOptions(), providerOptions()]);
  return (
    <>
      <PageHeader title={t("Maintenance")} description={t("{n} records, {cost} in total", { n: f.number(total), cost: f.money(cost) })} actions={
        <><Button asChild variant="secondary"><a href={`/api/reports/maintenance${withParams(sp, { format: "xlsx", page: undefined, from: String(sp.from || "2000-01-01"), to: String(sp.to || "2100-01-01") })}`} download><Download />{t("Export")}</a></Button><Button asChild variant="secondary"><Link href="/maintenance/new?mode=schedule"><CalendarPlus />{t("Schedule")}</Link></Button><Button asChild><Link href="/maintenance/new"><Plus />{t("Log service")}</Link></Button></>} />
      <Card className="overflow-hidden">
        <FilterBar search={t("Vehicle, invoice, work or provider")} dates filters={[
          { key: "status", label: t("Status"), options: MAINTENANCE_STATUSES.map((s) => ({ value: s, label: t(LABELS.maintenanceStatus[s]) })) },
          { key: "category", label: t("Category"), options: categories.map((c) => ({ value: c.id, label: t(c.name) })) }, { key: "provider", label: t("Service provider"), options: providers.map((p) => ({ value: p.id, label: p.name })) }]} />
        <MaintenanceTable rows={rows} {...{ sp, t, f }} empty={<EmptyState icon={Wrench} title={t("No maintenance records")} text={t("Log a finished service or schedule the next one.")} action={<Button asChild><Link href="/maintenance/new"><Plus />{t("Log service")}</Link></Button>} />} />
        <Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
      </Card>
    </>
  );
}
