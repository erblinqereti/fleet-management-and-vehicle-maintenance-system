import { PageHeader } from "@/components/bits";
import { VehicleForm } from "@/components/vehicle-form";
import { getI18n, requireUser } from "@/server/auth";
import { vehicleFormOptions } from "@/server/queries/form-options";
import { getToday } from "@/server/settings";

export async function generateMetadata() { return { title: (await getI18n()).t("Add vehicle") }; }
export default async function NewVehiclePage() {
  await requireUser("vehicles.manage");
  const [{ t }, options, today] = await Promise.all([getI18n(), vehicleFormOptions(), getToday()]);
  return <><PageHeader title={t("Add vehicle")} back={{ href: "/vehicles", label: t("Vehicles") }} /><VehicleForm {...options} today={today} /></>;
}
