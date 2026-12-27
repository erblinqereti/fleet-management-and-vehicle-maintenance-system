import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Details, PageHeader, Plate } from "@/components/bits";
import { PrintButton } from "@/components/print-button";
import { LABELS } from "@/lib/constants";
import { isUuid } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { listMaintenance } from "@/server/queries/lists";
import { qrSvg } from "@/server/qr";
import { vehicles } from "@/server/schema";
import { getSettings, getToday } from "@/server/settings";

export default async function PrintPage({ params }: PageProps<"/vehicles/[id]/print">) {
  await requireUser("vehicles.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [v] = await db.select().from(vehicles).where(eq(vehicles.id, id));
  if (!v) notFound();
  const [{ t, f }, { rows, cost }, settings, today, qr] = await Promise.all([getI18n(), listMaintenance({ status: "completed", sort: "date" }, { vehicleId: id, all: true }), getSettings(), getToday(), qrSvg(v.qrToken)]);
  return (
    <>
      <div className="no-print"><PageHeader title={t("Service history")} back={{ href: `/vehicles/${id}`, label: v.registration }} actions={<PrintButton />} /></div>
      <article className="mx-auto max-w-4xl rounded-xl border bg-white p-8 text-[#14233b] print:max-w-none print:rounded-none print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-6 border-b-2 border-[#155eef] pb-5">
          <div><p className="text-[13px] font-medium text-[#155eef]">{settings.companyName}</p><h1 className="mt-1 mb-3 text-2xl font-semibold text-[#102a56]">{t("Service history")}</h1><p className="flex items-center gap-3 text-lg font-medium"><Plate size="lg">{v.registration}</Plate>{v.manufacturer} {v.model}</p></div>
          <div className="w-24 shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
        </header>
        <Details className="grid-cols-3! py-5 [&_dt]:text-[#56657f]" items={[[t("VIN / chassis number"), v.vin], [t("Production year"), v.year], [t("Fuel"), t(LABELS.fuel[v.fuelType])], [t("Current mileage"), f.km(v.currentMileage)], [t("Purchase date"), v.purchaseDate && f.date(v.purchaseDate)], [t("Printed on"), f.date(today)]]} />
        <table className="w-full border-collapse text-[13px]">
          <thead><tr className="border-y border-[#c9d4e5] text-left">{[t("Date"), t("Mileage"), t("Service"), t("Service provider"), t("Invoice no."), t("Cost")].map((h, i) => <th key={h} className={`py-2 pr-3 font-semibold ${i === 5 ? "pr-0 text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(({ m, category, provider }) => (
            <tr key={m.id} className="break-inside-avoid border-b border-[#e1e8f2] align-top"><td className="py-2 pr-3 whitespace-nowrap">{f.date(m.serviceDate)}</td><td className="pr-3 py-2 whitespace-nowrap tabular-nums">{f.km(m.mileage!)}</td><td className="py-2 pr-3"><span className="font-medium">{t(category)}</span>{m.description && <span className="block text-[#56657f]">{m.description}</span>}</td><td className="py-2 pr-3">{provider ?? m.mechanic}</td><td className="py-2 pr-3">{m.invoiceNumber}</td><td className="py-2 text-right whitespace-nowrap tabular-nums">{f.money(m.totalCost)}</td></tr>))}</tbody>
          <tfoot><tr className="font-semibold"><td colSpan={5} className="py-3">{t("{n} services", { n: rows.length })}</td><td className="py-3 text-right tabular-nums">{f.money(cost)}</td></tr></tfoot>
        </table>
        {!rows.length && <p className="py-6 text-center text-[#56657f]">{t("No completed services yet")}</p>}
      </article>
    </>
  );
}
