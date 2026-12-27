import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/bits";
import { VehicleForm } from "@/components/vehicle-form";
import { isUuid } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { vehicleFormOptions } from "@/server/queries/form-options";
import { vehicles } from "@/server/schema";
import { getToday } from "@/server/settings";

export async function generateMetadata() { return { title: (await getI18n()).t("Edit vehicle") }; }
export default async function EditVehiclePage({ params }: PageProps<"/vehicles/[id]/edit">) {
  await requireUser("vehicles.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[v], { t }, options, today] = await Promise.all([db.select().from(vehicles).where(eq(vehicles.id, id)), getI18n(), vehicleFormOptions(), getToday()]);
  if (!v) notFound();
  const { manufacturer, model, registration, category, fuelType, status, vin, engineSize, transmission, departmentId, driverId, driverName, purchaseDate, insuranceExpiry, registrationExpiry, inspectionExpiry, notes, imageFileId, year, purchasePrice } = v;
  return (
    <>
      <PageHeader title={t("Edit vehicle")} back={{ href: `/vehicles/${id}`, label: v.registration }} />
      <VehicleForm {...options} today={today} vehicle={{ id, manufacturer, model, registration, category, fuelType, status, vin, engineSize, transmission, departmentId, driverId, driverName, purchaseDate, insuranceExpiry, registrationExpiry, inspectionExpiry, notes, imageFileId, year, purchasePrice }} />
    </>
  );
}
