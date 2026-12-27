import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/bits";
import { MaintenanceForm } from "@/components/maintenance-form";
import { isUuid, param, recordNo } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { maintenanceFormOptions } from "@/server/queries/maintenance-form";
import { maintenanceCategories, maintenanceRecords, providers, vehicles } from "@/server/schema";

export default async function EditMaintenancePage({ params, searchParams }: PageProps<"/maintenance/[id]/edit">) {
  const user = await requireUser("maintenance.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const complete = param(await searchParams, "complete") === "1";
  const [{ t }, options, [row]] = await Promise.all([getI18n(), maintenanceFormOptions(user), db.select({ m: maintenanceRecords, v: vehicles, c: maintenanceCategories, p: providers }).from(maintenanceRecords)
    .innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId)).innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId)).leftJoin(providers, eq(providers.id, maintenanceRecords.providerId)).where(eq(maintenanceRecords.id, id))]);
  if (!row) notFound();
  const { m, v, c, p } = row;
  // Archived or switched-off choices stay available on records that already use them.
  if (!options.vehicles.some((x) => x.id === v.id)) options.vehicles.push({ id: v.id, registration: v.registration, manufacturer: v.manufacturer, model: v.model, mileage: v.currentMileage, fuelType: v.fuelType });
  if (!options.categories.some((x) => x.id === c.id)) options.categories.push({ id: c.id, name: c.name, isRepair: c.isRepair, appliesToElectric: c.appliesToElectric });
  if (p && !options.providers.some((x) => x.id === p.id)) options.providers.push({ id: p.id, name: p.name });
  const { vehicleId, categoryId, description, scheduledDate, scheduledTime, serviceDate, mileage, partsCost, laborCost, totalCost, providerId, mechanic, invoiceNumber, nextServiceDate, nextServiceMileage, notes, problemReportId } = m;
  return (
    <><PageHeader title={complete ? t("Complete service") : t("Edit {name}", { name: recordNo(m.number) })} back={{ href: `/maintenance/${id}`, label: recordNo(m.number) }} />
      <MaintenanceForm {...options} cancel={`/maintenance/${id}`} values={{ id, status: complete ? "completed" : m.status, vehicleId, categoryId, description, scheduledDate, scheduledTime, serviceDate, mileage, partsCost, laborCost, totalCost, providerId, mechanic, invoiceNumber, nextServiceDate, nextServiceMileage, notes, problemReportId }} /></>
  );
}
