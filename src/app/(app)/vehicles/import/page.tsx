import { PageHeader } from "@/components/bits";
import { ImportForm } from "@/components/import-form";
import { getI18n, requireUser } from "@/server/auth";

export async function generateMetadata() { return { title: (await getI18n()).t("Import vehicles") }; }
export default async function ImportPage() {
  await requireUser("vehicles.manage");
  const { t } = await getI18n();
  return <><PageHeader title={t("Import vehicles")} back={{ href: "/vehicles", label: t("Vehicles") }} /><ImportForm /></>;
}
