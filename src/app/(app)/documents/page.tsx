import { FileText } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/bits";
import { UploadDialog } from "@/components/dialogs";
import { FilterBar } from "@/components/filter-bar";
import { DocumentTable } from "@/components/lists";
import { Pagination } from "@/components/table";
import { Card } from "@/components/ui/card";
import { DOCUMENT_TYPES, LABELS } from "@/lib/constants";
import { addDays } from "@/lib/dates";
import { getI18n, requireUser } from "@/server/auth";
import { listDocuments, PAGE_SIZE, vehicleOptions } from "@/server/queries/lists";
import { getSettings, getToday } from "@/server/settings";

export async function generateMetadata() { return { title: (await getI18n()).t("Documents") }; }
export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const user = await requireUser("documents.manage");
  const sp = await searchParams;
  const [{ t, f }, { rows, total, page }, vehicles, today, settings] = await Promise.all([getI18n(), listDocuments(sp), vehicleOptions(user), getToday(), getSettings()]);
  return (
    <>
      <PageHeader title={t("Documents")} description={t("{n} files", { n: total })} actions={<UploadDialog vehicles={vehicles} />} />
      <Card className="overflow-hidden">
        <FilterBar search={t("Title, file name or vehicle")} filters={[
          { key: "type", label: t("Type"), options: DOCUMENT_TYPES.map((d) => ({ value: d, label: t(LABELS.document[d]) })) }, { key: "until", label: t("Any expiry date"), options: [{ value: addDays(today, -1), label: t("Expired") }, { value: addDays(today, 30), label: t("Expired or within 30 days") }, { value: addDays(today, 90), label: t("Expired or within 90 days") }] },
          { key: "vehicle", label: t("Vehicle"), options: vehicles.map((v) => ({ value: v.id, label: `${v.registration} ${v.manufacturer} ${v.model}` })) }]} />
        <DocumentTable rows={rows} {...{ sp, t, f, today }} thresholds={settings} empty={<EmptyState icon={FileText} title={t("No documents")} text={t("Upload insurance policies, certificates and invoices to keep them with the vehicle.")} />} />
        <Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
      </Card>
    </>
  );
}
