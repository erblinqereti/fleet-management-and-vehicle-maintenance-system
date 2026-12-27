import { Download, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { EmptyState, LinkTabs, PageHeader } from "@/components/bits";
import { ColumnChart, RankChart } from "@/components/charts/charts";
import { ExpenseDialog } from "@/components/dialogs";
import { FilterBar } from "@/components/filter-bar";
import { CostTable } from "@/components/lists";
import { Pagination, withParams } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EXPENSE_CATEGORIES, LABELS } from "@/lib/constants";
import { addMonths, daysBetween, endOfMonth, isDay, startOfMonth, startOfYear, addDays } from "@/lib/dates";
import { cn, param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { listCosts, PAGE_SIZE, providerOptions, vehicleOptions } from "@/server/queries/lists";
import { between, costByServiceCategory, costByType, costByVehicle, costMonths, costTotal } from "@/server/queries/stats";
import { getToday } from "@/server/settings";
import type { Formatter } from "@/lib/format";
import type { T } from "@/lib/i18n";

export async function generateMetadata() { return { title: (await getI18n()).t("Expenses") }; }

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const user = await requireUser("expenses.view");
  const sp = await searchParams, list = param(sp, "view") === "list";
  const [{ t, f }, today, vehicles, providers] = await Promise.all([getI18n(), getToday(), vehicleOptions(user), providerOptions()]);
  const period = { from: param(sp, "from"), to: param(sp, "to") };
  const from = isDay(period.from) ? period.from : startOfYear(today), to = isDay(period.to) ? period.to : today;
  return (
    <>
      <PageHeader title={t("Expenses")} actions={<><Button asChild variant="secondary"><a href={`/api/reports/expenses${withParams(sp, { format: "xlsx", page: undefined, view: undefined, from: list ? period.from ?? "2000-01-01" : from, to: list ? period.to ?? "2100-01-01" : to })}`} download><Download />{t("Export")}</a></Button><ExpenseDialog trigger={<Button><Plus />{t("Add expense")}</Button>} {...{ vehicles, providers, today }} /></>} />
      <LinkTabs active={list ? "list" : "overview"} tabs={[{ id: "overview", label: t("Overview"), href: "/expenses" }, { id: "list", label: t("All expenses"), href: "/expenses?view=list" }]} />
      {list ? <Ledger {...{ sp, t, f, today, vehicles, providers }} /> : <Overview {...{ from, to, t, f, today }} fleet={vehicles.length} custom={!!(period.from || period.to)} />}
    </>
  );
}

async function Ledger({ sp, t, f, today, vehicles, providers }: { sp: Awaited<PageProps<"/expenses">["searchParams"]>; t: T; f: Formatter; today: string; vehicles: Awaited<ReturnType<typeof vehicleOptions>>; providers: { id: string; name: string }[] }) {
  const { rows, total, amount, page } = await listCosts(sp);
  return (
    <Card className="overflow-hidden">
      <FilterBar keep={["view"]} dates search={t("Vehicle, invoice or description")} filters={[{ key: "category", label: t("Type"), options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(LABELS.expense[c]) })) }, { key: "vehicle", label: t("Vehicle"), options: vehicles.map((v) => ({ value: v.id, label: `${v.registration} ${v.manufacturer} ${v.model}` })) }]} />
      <p className="border-t px-5 py-2.5 text-muted">{t("Total of this selection:")} <strong className="font-semibold text-ink">{f.money(amount)}</strong></p>
      <CostTable rows={rows} {...{ sp, t, f }} edit={{ vehicles, providers, today }} empty={<EmptyState icon={Wallet} title={t("No expenses")} text={t("Costs of completed services appear here automatically. Add fuel, insurance and other costs yourself.")} />} />
      <Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
    </Card>
  );
}

async function Overview({ from, to, t, f, today, fleet, custom }: { from: string; to: string; t: T; f: Formatter; today: string; fleet: number; custom: boolean }) {
  const keys: string[] = [];
  for (let m = startOfMonth(to); keys.length < 24 && (m >= startOfMonth(from) || keys.length < 12); m = addMonths(m, -1)) keys.unshift(m.slice(0, 7));
  const length = daysBetween(from, to);
  const [now, before, lastYear, month, months, previousMonths, types, services, byVehicle, top] = await Promise.all([
    costTotal(between(from, to)), costTotal(between(addDays(from, -length - 1), addDays(from, -1))), costTotal(between(addMonths(from, -12), addMonths(to, -12))), costTotal(between(startOfMonth(today), endOfMonth(today))),
    costMonths(keys), costMonths(keys.map((k) => addMonths(k + "-01", -12).slice(0, 7))), costByType(between(from, to)), costByServiceCategory(from, to), costByVehicle(between(from, to), 10), costByVehicle(between(from, to), 10, true)]);
  const presets = [[t("This month"), startOfMonth(today), today], [t("Last month"), addMonths(startOfMonth(today), -1), addDays(startOfMonth(today), -1)], [t("This year"), startOfYear(today), today], [t("Last year"), addMonths(startOfYear(today), -12), addDays(startOfYear(today), -1)], [t("Last 12 months"), addDays(addMonths(today, -12), 1), today]] as const;
  const compare = (value: number) => value ? `${now.total >= value ? "+" : "−"}${f.percent(Math.abs(Math.round((now.total / value - 1) * 100)))}` : "–";
  return (
    <div className="grid gap-4">
      <Card><FilterBar dates={{ from, to }}><div className="flex flex-wrap gap-1">{presets.map(([label, a, b]) => <Link key={label} scroll={false} href={`/expenses?from=${a}&to=${b}`} className={cn("rounded-lg px-2.5 py-1.5 text-[13px] font-medium", a === from && b === to ? "bg-primary-soft text-primary-ink" : "text-muted hover:bg-hover hover:text-ink")}>{label}</Link>)}</div></FilterBar></Card>
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {[[custom ? t("Expenses in this period") : t("Expenses this year"), f.money(now.total), `${f.date(from)} – ${f.date(to)}`], [t("Of which maintenance"), f.money(now.maintenance), t("{p} of all expenses", { p: f.percent(now.total ? Math.round((now.maintenance / now.total) * 100) : 0) })],
          [t("Average maintenance per vehicle"), f.money(fleet ? now.maintenance / fleet : 0), t("{n} active vehicles", { n: fleet })], [t("Expenses this month"), f.money(month.total), t("{amount} maintenance", { amount: f.money(month.maintenance) })]].map(([l, v, n]) => <Card key={l} className="p-4"><p className="text-[13px] text-muted">{l}</p><p className="mt-1 text-2xl font-semibold tracking-tight text-navy">{v}</p><p className="text-[13px] text-muted">{n}</p></Card>)}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <ColumnChart className="xl:col-span-2" title={t("Monthly expenses")} unit="money" data={months.map((m) => ({ label: f.monthShort(m.month), full: f.month(m.month), maintenance: m.maintenance, other: m.other }))} series={[{ key: "maintenance", label: t("Maintenance"), color: 1 }, { key: "other", label: t("Fuel, insurance and other"), color: 2 }]} />
        <RankChart title={t("Expenses by type")} description={`${f.date(from)} – ${f.date(to)}`} unit="money" head={[t("Type"), t("Cost")]} data={types.map((x) => ({ label: t(LABELS.expense[x.category]), value: x.total }))} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <RankChart title={t("Most expensive to maintain")} description={t("Maintenance only")} unit="money" head={[t("Vehicle"), t("Cost")]} data={top.map((v) => ({ label: v.registration, note: `${v.manufacturer} ${v.model}`, value: v.total, href: `/vehicles/${v.vehicleId}?tab=expenses` }))} />
        <RankChart title={t("Expenses by vehicle")} description={t("All expenses")} unit="money" head={[t("Vehicle"), t("Cost")]} data={byVehicle.map((v) => ({ label: v.registration, note: `${v.manufacturer} ${v.model}`, value: v.total, href: `/vehicles/${v.vehicleId}?tab=expenses` }))} />
        <RankChart title={t("Expenses by maintenance category")} unit="money" head={[t("Category"), t("Cost")]} data={services.slice(0, 10).map((c) => ({ label: t(c.category), value: c.total }))} />
      </div>
      <Card className="overflow-hidden"><CardHeader title={t("Comparison")} description={t("The previous period had {a} in total ({ap}). The same period last year had {b} ({bp}).", { a: f.money(before.total), ap: compare(before.total), b: f.money(lastYear.total), bp: compare(lastYear.total) })} />
        <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-y bg-bg/70 text-[13px] text-muted">{[t("Month"), t("Total"), t("One year earlier"), t("Change")].map((h, i) => <th key={h} className={cn("px-5 py-2 font-medium", i && "text-right")}>{h}</th>)}</tr></thead>
          <tbody>{months.map((m, i) => { const p = previousMonths[i].total; return <tr key={m.month} className="border-b last:border-0"><td className="px-5 py-2">{f.month(m.month)}</td><td className="px-5 py-2 text-right font-medium tabular-nums">{f.money(m.total)}</td><td className="px-5 py-2 text-right text-muted tabular-nums">{f.money(p)}</td><td className="px-5 py-2 text-right tabular-nums">{p ? `${m.total >= p ? "+" : "−"}${f.percent(Math.abs(Math.round((m.total / p - 1) * 100)))}` : "–"}</td></tr>; })}</tbody></table></div></Card>
    </div>
  );
}
