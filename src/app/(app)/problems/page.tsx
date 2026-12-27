import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/bits";
import { FilterBar } from "@/components/filter-bar";
import { ProblemTable } from "@/components/lists";
import { Pagination } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LABELS, PRIORITIES, PROBLEM_STATUSES } from "@/lib/constants";
import { getI18n, requireUser } from "@/server/auth";
import { listProblems, PAGE_SIZE } from "@/server/queries/lists";

export async function generateMetadata() { return { title: (await getI18n()).t("Problem reports") }; }
export default async function ProblemsPage({ searchParams }: PageProps<"/problems">) {
  const user = await requireUser();
  const sp = await searchParams;
  const [{ t, f }, { rows, total, page }] = await Promise.all([getI18n(), listProblems(user, sp)]);
  return (
    <>
      <PageHeader title={t("Problem reports")} actions={<Button asChild><Link href="/problems/new"><TriangleAlert />{t("Report a problem")}</Link></Button>} />
      <Card className="overflow-hidden">
        <FilterBar search={t("Vehicle or description")} filters={[{ key: "status", label: t("Status"), options: [{ value: "active", label: t("Open and in review") }, ...PROBLEM_STATUSES.map((s) => ({ value: s, label: t(LABELS.problemStatus[s]) }))] }, { key: "priority", label: t("Priority"), options: PRIORITIES.map((p) => ({ value: p, label: t(LABELS.priority[p]) })) }]} />
        <ProblemTable rows={rows} {...{ sp, t, f }} empty={<EmptyState icon={CircleCheck} title={t("No problems reported")} />} /><Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
      </Card>
    </>
  );
}
