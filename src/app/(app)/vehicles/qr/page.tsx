import { and, inArray, isNull } from "drizzle-orm";
import { QrCode } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/bits";
import { PrintButton } from "@/components/print-button";
import { Card } from "@/components/ui/card";
import { isUuid, param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { qrSvg, qrUrl } from "@/server/qr";
import { vehicles } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("QR labels") }; }
export default async function QrPage({ searchParams }: PageProps<"/vehicles/qr">) {
  await requireUser("vehicles.manage");
  const ids = param(await searchParams, "ids")?.split(",").filter(isUuid);
  const [{ t }, rows] = await Promise.all([getI18n(), db.select().from(vehicles).where(and(isNull(vehicles.archivedAt), ids?.length ? inArray(vehicles.id, ids) : undefined)).orderBy(vehicles.registration)]);
  const labels = await Promise.all(rows.map(async (v) => ({ v, svg: await qrSvg(v.qrToken) })));
  const local = /localhost|127\.0\.0\.1/.test(qrUrl(""));
  return (
    <>
      <div className="no-print">
        <PageHeader title={t("QR labels")} description={t("Stick a label in each vehicle. Scanning it opens the page to update mileage or report a problem.")} back={{ href: "/vehicles", label: t("Vehicles") }} actions={<PrintButton />} />
        {local && <p className="mb-4 rounded-xl bg-warn-soft px-5 py-3 text-warn-ink">{t("These codes point to localhost and will not work on phones. Set APP_URL to the real address before printing.")}</p>}
      </div>
      {!labels.length ? <Card><EmptyState icon={QrCode} title={t("No vehicles yet")} /></Card> : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5 print:grid-cols-3">
          {labels.map(({ v, svg }) => (
            <li key={v.id} className="flex break-inside-avoid flex-col items-center rounded-xl border border-[#c9d4e5] bg-white p-4 text-center text-[#14233b]">
              <div className="w-full max-w-36" dangerouslySetInnerHTML={{ __html: svg }} /><p className="mt-3 text-lg font-semibold">{v.registration}</p><p className="text-[13px]">{v.manufacturer} {v.model}</p><p className="mt-1 text-[12px] text-[#56657f]">{t("Scan for mileage and problems")}</p>
            </li>))}
        </ul>)}
    </>
  );
}
