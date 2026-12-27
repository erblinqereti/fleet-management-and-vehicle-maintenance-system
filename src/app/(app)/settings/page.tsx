import { and, count, eq, isNull } from "drizzle-orm";
import { Building2, Wrench } from "lucide-react";
import { CategoryDialog, DeleteCategory, DeleteDepartment, DepartmentDialog } from "@/components/admin-dialogs";
import { Badge, EmptyState, LinkTabs, PageHeader } from "@/components/bits";
import { DataSettings, GeneralSettings } from "@/components/settings-forms";
import { DataTable } from "@/components/table";
import { Card, CardHeader } from "@/components/ui/card";
import { oneOf, param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { emailConfigured } from "@/server/email";
import { departments, maintenanceCategories, serviceIntervals, vehicles } from "@/server/schema";
import { getSettings } from "@/server/settings";

export async function generateMetadata() { return { title: (await getI18n()).t("Settings") }; }
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  await requireUser("settings.manage");
  const tab = oneOf(param(await searchParams, "tab"), ["general", "intervals", "departments", "data"]) ?? "general";
  const { t, f } = await getI18n();
  return (
    <>
      <PageHeader title={t("Settings")} />
      <LinkTabs active={tab} tabs={[{ id: "general", label: t("General"), href: "/settings" }, { id: "intervals", label: t("Categories and intervals"), href: "?tab=intervals" }, { id: "departments", label: t("Departments"), href: "?tab=departments" }, { id: "data", label: t("Data and email"), href: "?tab=data" }]} />
      {tab === "general" && <GeneralSettings s={await getSettings()} timeZones={Intl.supportedValuesOf("timeZone")} />}
      {tab === "data" && <DataSettings email={emailConfigured()} demo={(await db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.isDemo, true)).limit(1)).length > 0} />}
      {tab === "intervals" && await renderIntervals()}
      {tab === "departments" && await renderDepartments()}
    </>
  );
  async function renderIntervals() {
    const rows = await db.select({ c: maintenanceCategories, km: serviceIntervals.intervalKm, months: serviceIntervals.intervalMonths }).from(maintenanceCategories).leftJoin(serviceIntervals, and(eq(serviceIntervals.categoryId, maintenanceCategories.id), isNull(serviceIntervals.vehicleId))).orderBy(maintenanceCategories.sortOrder, maintenanceCategories.name);
    return <Card className="overflow-hidden"><CardHeader title={t("Maintenance categories and default intervals")} description={t("The intervals are starting values. Check them against the manual of your vehicles, and set exceptions in the vehicle profile.")} action={<CategoryDialog />} />
      <DataTable t={t} rows={rows} rowKey={(r) => r.c.id} empty={<EmptyState icon={Wrench} title={t("No categories")} />} columns={[
        { key: "name", header: t("Category"), cell: ({ c }) => <><span className={c.active ? "font-medium" : "text-muted line-through"}>{t(c.name)}</span>{c.isRepair && <Badge className="ml-2">{t("Repair")}</Badge>}</> },
        { key: "km", header: t("Distance"), right: true, cell: (r) => (r.km ? f.km(r.km) : "–") }, { key: "months", header: t("Time"), right: true, cell: (r) => (r.months ? t("{n} months", { n: r.months }) : "–") }, { key: "electric", header: t("Electric vehicles"), hide: "md", cell: ({ c }) => (c.appliesToElectric ? t("Yes") : t("No")) },
        { key: "menu", header: "", className: "w-24", cell: ({ c, km, months }) => <div className="flex justify-end"><CategoryDialog category={{ id: c.id, name: c.name, isRepair: c.isRepair, isTires: c.isTires, appliesToElectric: c.appliesToElectric, active: c.active, intervalKm: km, intervalMonths: months }} /><DeleteCategory id={c.id} name={t(c.name)} /></div> }]} /></Card>;
  }
  async function renderDepartments() {
    const rows = await db.select({ id: departments.id, name: departments.name, n: count(vehicles.id) }).from(departments).leftJoin(vehicles, eq(vehicles.departmentId, departments.id)).groupBy(departments.id).orderBy(departments.name);
    return <Card className="max-w-3xl overflow-hidden"><CardHeader title={t("Departments")} action={<DepartmentDialog />} /><DataTable t={t} rows={rows} rowKey={(r) => r.id} empty={<EmptyState compact icon={Building2} title={t("No departments yet")} />} columns={[{ key: "name", header: t("Name"), cell: (r) => <span className="font-medium">{t(r.name)}</span> }, { key: "n", header: t("Vehicles"), right: true, cell: (r) => r.n }, { key: "menu", header: "", className: "w-24", cell: (r) => <div className="flex justify-end"><DepartmentDialog department={{ id: r.id, name: r.name }} /><DeleteDepartment id={r.id} name={t(r.name)} /></div> }]} /></Card>;
  }
}
