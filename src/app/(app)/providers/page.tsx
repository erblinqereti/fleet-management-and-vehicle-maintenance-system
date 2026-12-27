import { Building2, Plus } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/bits";
import { ProviderDialog, ProviderRowMenu } from "@/components/dialogs";
import { FilterBar } from "@/components/filter-bar";
import { DataTable, Pagination } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getI18n, requireUser } from "@/server/auth";
import { listProviders, PAGE_SIZE } from "@/server/queries/lists";

export async function generateMetadata() { return { title: (await getI18n()).t("Service providers") }; }
export default async function ProvidersPage({ searchParams }: PageProps<"/providers">) {
  await requireUser("providers.manage");
  const sp = await searchParams;
  const [{ t, f }, { rows, total, page }] = await Promise.all([getI18n(), listProviders(sp)]);
  const add = <ProviderDialog trigger={<Button><Plus />{t("Add service provider")}</Button>} />;
  return (
    <>
      <PageHeader title={t("Service providers")} description={t("Workshops, dealers and mechanics")} actions={add} />
      <Card className="overflow-hidden">
        <FilterBar search={t("Name, contact or address")} filters={[{ key: "archived", label: t("Active"), options: [{ value: "1", label: t("Archived") }] }]} />
        <DataTable t={t} sp={sp} rows={rows} rowKey={(r) => r.p.id} empty={<EmptyState icon={Building2} title={t("No service providers")} text={t("Add the workshops you work with to see how much you spend at each one.")} />} columns={[
          { key: "name", header: t("Name"), sort: true, cell: ({ p }) => <Link href={`/maintenance?provider=${p.id}`} className="hover:underline"><span className="font-medium">{p.name}</span>{p.address && <span className="block text-[13px] text-muted">{p.address}</span>}</Link> },
          { key: "contact", header: t("Contact"), hide: "md", cell: ({ p }) => <>{p.contactPerson && <span className="block">{p.contactPerson}</span>}{p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="block text-primary-ink hover:underline">{p.phone}</a>}{p.email && <a href={`mailto:${p.email}`} className="block text-primary-ink hover:underline">{p.email}</a>}{!p.contactPerson && !p.phone && !p.email && "–"}</> },
          { key: "jobs", header: t("Services"), sort: true, right: true, cell: (r) => f.number(r.jobs ?? 0) }, { key: "spent", header: t("Total cost"), sort: true, right: true, cell: (r) => f.money(r.spent ?? 0) }, { key: "last", header: t("Last service"), sort: true, hide: "lg", cell: (r) => f.date(r.last) },
          { key: "menu", header: "", className: "w-24", cell: ({ p }) => <ProviderRowMenu provider={{ id: p.id, name: p.name, contactPerson: p.contactPerson, phone: p.phone, email: p.email, address: p.address, notes: p.notes, archived: p.archived }} /> }]} />
        <Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
      </Card>
    </>
  );
}
