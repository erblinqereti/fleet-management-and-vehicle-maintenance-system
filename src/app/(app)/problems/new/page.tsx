import { EmptyState, PageHeader } from "@/components/bits";
import { ProblemForm } from "@/components/problem-form";
import { Card } from "@/components/ui/card";
import { Car } from "lucide-react";
import { param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { vehicleOptions } from "@/server/queries/lists";

export async function generateMetadata() { return { title: (await getI18n()).t("Report a problem") }; }
export default async function NewProblemPage({ searchParams }: PageProps<"/problems/new">) {
  const user = await requireUser();
  const vehicleId = param(await searchParams, "vehicle");
  const [{ t }, vehicles] = await Promise.all([getI18n(), vehicleOptions(user)]);
  return (
    <div className="mx-auto max-w-2xl"><PageHeader title={t("Report a problem")} back={{ href: "/problems", label: t("Problem reports") }} />
      <Card className="p-5">{vehicles.length ? <ProblemForm vehicles={vehicles} vehicleId={vehicleId} cancel="/problems" /> : <EmptyState icon={Car} title={t("No vehicle is assigned to you")} text={t("Scan the QR code in the vehicle to report a problem with it.")} />}</Card></div>
  );
}
