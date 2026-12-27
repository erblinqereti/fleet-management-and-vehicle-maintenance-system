import { oneOf } from "@/lib/utils";
import { isDay, todayIn } from "@/lib/dates";
import { getI18n } from "@/server/auth";
import { toCsv, toPdf, toXlsx } from "@/server/export";
import { buildReport, REPORTS, type ReportId } from "@/server/reports";
import { download, guarded, notFoundResponse } from "@/server/route";
import { getSettings } from "@/server/settings";

const TYPES = {
  pdf: "application/pdf", csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

export async function GET(req: Request, { params }: RouteContext<"/api/reports/[id]">) {
  const { id } = await params;
  return guarded("reports.view", async (user) => {
    const sp = Object.fromEntries(new URL(req.url).searchParams);
    const report = oneOf(id, Object.keys(REPORTS) as ReportId[]);
    const format = oneOf(sp.format, Object.keys(TYPES) as (keyof typeof TYPES)[]);
    if (!report || !format) return notFoundResponse();
    for (const k of ["from", "to"]) if (!isDay(sp[k])) delete sp[k];
    const { t, f, timeZone, currency } = await getI18n();
    const { companyName } = await getSettings();
    const today = todayIn(timeZone);
    const data = await buildReport(report, sp, { user, t, f, today, timeZone });
    const ctx = { t, f, companyName, currency };
    const body = format === "csv" ? toCsv(data) : format === "xlsx" ? await toXlsx(data, ctx) : await toPdf(data, ctx);
    return download(body, `${report}-report-${today}.${format}`, TYPES[format]);
  });
}
