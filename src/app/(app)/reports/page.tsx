import { ChartNoAxesCombined, Download } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/bits";
import { RankChart, ColumnChart } from "@/components/charts/charts";
import { ReportFilters } from "@/components/report-filters";
import { withParams } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isDay, startOfYear } from "@/lib/dates";
import { cn, isUuid, oneOf, param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { vehicleOptions } from "@/server/queries/lists";
import { buildReport, columnTotals, formatCell, REPORT_FILTERS, REPORTS, type ReportId } from "@/server/reports";
import { getToday } from "@/server/settings";

export async function generateMetadata() { return { title: (await getI18n()).t("Reports") }; }
const PREVIEW = 100;

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser("reports.view");
  const sp = await searchParams;
  const ids = Object.keys(REPORTS) as ReportId[], type = oneOf(param(sp, "type"), ids) ?? "monthly", uses = REPORT_FILTERS[type];
  const [{ t, f, timeZone }, today, vehicles] = await Promise.all([getI18n(), getToday(), vehicleOptions(user)]);
  const day = (k: string, fallback: string) => { const v = param(sp, k); return isDay(v) ? v : fallback; };
  const vehicle = param(sp, "vehicle");
  const values: Record<string, string> = { type, ...(uses.period ? { from: day("from", startOfYear(today)), to: day("to", today) } : {}), ...(uses.vehicle && isUuid(vehicle) ? { vehicle } : {}) };
  const incomplete = uses.vehicle === "required" && !values.vehicle;
  const report = incomplete ? null : await buildReport(type, values, { user, t, f, today, timeZone });
  const totals = report && columnTotals(report);
  const right = (x: string) => !["text", "date"].includes(x);
  return (
    <>
      <PageHeader title={t("Reports")} />
      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label={t("Reports")} className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"><ul className="flex gap-1 lg:grid">{ids.map((id) => <li key={id}><Link scroll={false} href={withParams(values, { type: id })} aria-current={id === type ? "page" : undefined} className={cn("block rounded-lg px-3 py-2 font-medium whitespace-nowrap lg:whitespace-normal", id === type ? "bg-primary-soft text-primary-ink" : "text-muted hover:bg-hover hover:text-ink")}>{t(REPORTS[id])}</Link></li>)}</ul></nav>
        <div className="grid min-w-0 gap-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-navy">{t(REPORTS[type])}</h2>{report && <p className="text-muted">{report.subtitle}</p>}</div>
              {report && <div className="flex gap-2">{(["pdf", "xlsx", "csv"] as const).map((format) => <Button key={format} asChild variant={format === "pdf" ? "primary" : "secondary"}><a href={`/api/reports/${type}${withParams(values, { type: undefined, format })}`} download><Download />{format === "xlsx" ? "Excel" : format.toUpperCase()}</a></Button>)}</div>}</div>
            {(uses.period || uses.vehicle) && <div className="mt-4 border-t pt-4"><ReportFilters values={values} vehicles={uses.vehicle ? vehicles : null} period={!!uses.period} /></div>}
          </Card>
          {!report ? <Card><EmptyState icon={ChartNoAxesCombined} title={t("Choose a vehicle")} text={t("The report shows every service and cost of one vehicle.")} /></Card> : (
            <>
              {report.summary.length > 0 && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{report.summary.map((s) => <Card key={s.label} className="p-4"><p className="text-[13px] text-muted">{s.label}</p><p className="mt-1 text-xl font-semibold tracking-tight text-navy">{s.value}</p></Card>)}</div>}
              {report.chart && (type === "monthly" || type === "annual"
                ? <ColumnChart title={report.chart.title} unit="money" data={report.chart.labels.map((label, i) => ({ label, value: report.chart!.values[i] }))} series={[{ key: "value", label: report.chart.title, color: 1 }]} />
                : <RankChart title={report.chart.title} unit={report.chart.type === "money" ? "money" : "number"} head={[report.columns[0].label, report.chart.title]} data={report.chart.labels.map((label, i) => ({ label, value: report.chart!.values[i] }))} />)}
              <Card className="overflow-hidden">
                {!report.rows.length ? <EmptyState icon={ChartNoAxesCombined} title={t("Nothing to report for this selection.")} /> : (
                  <div className="overflow-x-auto"><table className="w-full text-left text-[13px]">
                    <thead><tr className="border-b bg-bg/70 text-muted">{report.columns.map((c) => <th key={c.key} className={cn("px-3 py-2 font-medium whitespace-nowrap first:pl-5 last:pr-5", right(c.type) && "text-right")}>{c.label}</th>)}</tr></thead>
                    <tbody>{report.rows.slice(0, PREVIEW).map((r, i) => <tr key={i} className="border-b last:border-0">{report.columns.map((c) => <td key={c.key} className={cn("max-w-72 truncate px-3 py-2 first:pl-5 last:pr-5", right(c.type) ? "text-right whitespace-nowrap tabular-nums" : "whitespace-nowrap")}>{formatCell(r[c.key], c.type, f)}</td>)}</tr>)}</tbody>
                    {Object.keys(totals!).length > 0 && <tfoot><tr className="border-t bg-primary-soft/60 font-semibold">{report.columns.map((c, i) => <td key={c.key} className={cn("px-3 py-2.5 whitespace-nowrap first:pl-5 last:pr-5", right(c.type) && "text-right tabular-nums")}>{c.total ? formatCell(totals![c.key], c.type, f) : i === 0 ? t("Total") : ""}</td>)}</tr></tfoot>}
                  </table></div>)}
                {report.rows.length > PREVIEW && <p className="border-t px-5 py-3 text-[13px] text-muted">{t("Showing the first {n} of {total} rows. Exports contain all of them.", { n: PREVIEW, total: report.rows.length })}</p>}
              </Card>
            </>)}
        </div>
      </div>
    </>
  );
}
