import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/bits";
import { MaintenanceForm, type MaintenanceValues } from "@/components/maintenance-form";
import { LABELS } from "@/lib/constants";
import { isDay } from "@/lib/dates";
import { isUuid, param, problemNo } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { maintenanceFormOptions } from "@/server/queries/maintenance-form";
import { problemReports } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("New maintenance entry") }; }
export default async function NewMaintenancePage({ searchParams }: PageProps<"/maintenance/new">) {
  const user = await requireUser("maintenance.manage");
  const sp = await searchParams, problemId = param(sp, "problem"), date = param(sp, "date");
  const [{ t }, options, [problem]] = await Promise.all([getI18n(), maintenanceFormOptions(user), isUuid(problemId) ? db.select().from(problemReports).where(eq(problemReports.id, problemId)) : []]);
  const plan = param(sp, "mode") === "schedule" || !!problem;
  const values: MaintenanceValues = {
    status: plan ? "scheduled" : "completed", vehicleId: problem?.vehicleId ?? param(sp, "vehicle"), categoryId: param(sp, "category"), scheduledDate: isDay(date) ? date : plan ? options.today : null,
    problemReportId: problem?.id, description: problem ? `${problemNo(problem.number)} ${t(LABELS.problem[problem.category])}: ${problem.description}` : undefined,
  };
  return (
    <><PageHeader title={plan ? t("Schedule maintenance") : t("Log service")} description={problem && t("The problem report closes when this job is completed.")} back={problem ? { href: `/problems/${problem.id}`, label: problemNo(problem.number) } : { href: "/maintenance", label: t("Maintenance") }} />
      <MaintenanceForm values={values} {...options} cancel={problem ? `/problems/${problem.id}` : values.vehicleId ? `/vehicles/${values.vehicleId}` : "/maintenance"} /></>
  );
}
