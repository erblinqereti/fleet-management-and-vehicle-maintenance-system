import { PageHeader } from "@/components/bits";
import { FilterBar } from "@/components/filter-bar";
import { ActivityList } from "@/components/lists";
import { Pagination } from "@/components/table";
import { Card } from "@/components/ui/card";
import { LABELS } from "@/lib/constants";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { listActivity, PAGE_SIZE } from "@/server/queries/lists";
import { users } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("Activity log") }; }
export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  await requireUser("activity.view");
  const sp = await searchParams;
  const [{ t, f }, { rows, total, page }, people] = await Promise.all([getI18n(), listActivity(sp), db.select({ value: users.id, label: users.name }).from(users).orderBy(users.name)]);
  return (
    <>
      <PageHeader title={t("Activity log")} description={t("Every change, with who made it and when")} />
      <Card><FilterBar search={t("Vehicle, record or person")} filters={[{ key: "user", label: t("Everyone"), options: people }, { key: "entity", label: t("All types"), options: Object.entries(LABELS.entity).filter(([, l]) => l).map(([value, l]) => ({ value, label: t(l) })) }]} /><div className="border-t"><ActivityList rows={rows} {...{ t, f }} /></div><Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} /></Card>
    </>
  );
}
