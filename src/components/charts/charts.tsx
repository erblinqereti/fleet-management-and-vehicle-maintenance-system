"use client";

import { ChartColumn, Table2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { useI18n } from "../i18n";
import { Card, CardHeader } from "../ui/card";

export type Series = { key: string; label: string; color: 1 | 2 };
type Row = { label: string; full?: string } & Record<string, string | number | undefined>;
type Unit = "money" | "number";
const color = (n: 1 | 2) => `var(--chart-${n})`;

/** Every chart can be switched to a table, for exact values and for screen readers. */
function ChartCard({ title, description, table, empty, legend, children, className }: { title: string; description?: string; table: React.ReactNode; empty?: boolean; legend?: Series[]; children: React.ReactNode; className?: string }) {
  const { t } = useI18n();
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={cn("flex min-w-0 flex-col", className)}>
      <CardHeader title={title} description={description} action={!empty && (
        <button type="button" onClick={() => setAsTable(!asTable)} aria-pressed={asTable} className="no-print -mr-1.5 rounded-lg p-1.5 text-muted hover:bg-hover hover:text-ink" title={asTable ? t("Show chart") : t("Show table")} aria-label={asTable ? t("Show chart") : t("Show table")}>
          {asTable ? <ChartColumn className="size-4" /> : <Table2 className="size-4" />}
        </button>)} />
      <div className="flex flex-1 flex-col px-5 pb-4">
        {empty ? <p className="flex min-h-40 flex-1 items-center justify-center text-center text-muted">{t("No data yet. The chart fills in as records are added.")}</p> : asTable ? <div className="max-h-72 overflow-auto">{table}</div> : (
          <>
            {legend && legend.length > 1 && <ul className="mb-2 flex flex-wrap gap-4 text-[13px] text-muted">{legend.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: color(s.color) }} />{s.label}</li>)}</ul>}
            {children}
          </>
        )}
      </div>
    </Card>
  );
}

function ValueTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left">
      <thead><tr className="text-[13px] text-muted">{head.map((h, i) => <th key={i} className={cn("sticky top-0 bg-card py-1.5 font-medium", i && "text-right")}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className={cn("py-1.5", j && "text-right tabular-nums")}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function ColumnChart({ title, description, data, series, unit, className }: { title: string; description?: string; data: Row[]; series: Series[]; unit: Unit; className?: string }) {
  const { t, f } = useI18n();
  const show = (n: number) => (unit === "money" ? f.money(n) : f.number(n));
  const empty = !data.some((d) => series.some((s) => Number(d[s.key]) > 0));
  return (
    <ChartCard {...{ title, description, empty, className }} legend={series}
      table={<ValueTable head={[t("Month"), ...series.map((s) => s.label)]} rows={data.map((d) => [d.full ?? d.label, ...series.map((s) => show(Number(d[s.key])))])} />}>
      <div className="h-60" role="img" aria-label={title}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 240 }}>
          <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} interval="preserveStartEnd" minTickGap={14} />
            <YAxis width={56} tickLine={false} axisLine={false} allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 12 }} tickFormatter={(v: number) => (unit === "money" ? f.moneyShort(v) : f.number(v))} />
            <Tooltip cursor={{ fill: "var(--hover)" }} isAnimationActive={false} content={({ active, payload }) => active && payload?.length ? (
              <div className="rounded-lg border bg-raised px-3 py-2 text-[13px] shadow-pop">
                <p className="mb-1 font-medium">{(payload[0].payload as Row).full ?? (payload[0].payload as Row).label}</p>
                {series.map((s) => <p key={s.key} className="flex items-center gap-2"><span className="size-2 rounded-[2px]" style={{ background: color(s.color) }} /><span className="text-muted">{s.label}</span><span className="ml-auto pl-4 font-medium tabular-nums">{show(Number((payload[0].payload as Row)[s.key]))}</span></p>)}
              </div>) : null} />
            {series.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId="a" fill={color(s.color)} stroke="var(--card)" strokeWidth={series.length > 1 ? 1 : 0} maxBarSize={24} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

/** Horizontal bars with the value at the end. Plain HTML, so long names stay readable on phones. */
export function RankChart({ title, description, data, unit, className, head }: { title: string; description?: string; data: { label: string; value: number; note?: string; href?: string }[]; unit: Unit; className?: string; head: [string, string] }) {
  const { f } = useI18n();
  const show = (n: number) => (unit === "money" ? f.money(n) : f.number(n));
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <ChartCard {...{ title, description, className }} empty={!data.some((d) => d.value > 0)} table={<ValueTable head={head} rows={data.map((d) => [d.note ? `${d.label} · ${d.note}` : d.label, show(d.value)])} />}>
      <ul className="grid gap-2.5">
        {data.map((d, i) => (
          <li key={i} title={`${d.label}${d.note ? ` · ${d.note}` : ""}: ${show(d.value)}`}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="truncate">{d.href ? <Link href={d.href} className="font-medium hover:underline">{d.label}</Link> : <span className="font-medium">{d.label}</span>}{d.note && <span className="text-muted"> {d.note}</span>}</span>
              <span className="tabular-nums">{show(d.value)}</span>
            </div>
            <div className="mt-1 h-2 rounded-r bg-hover"><div className="h-2 rounded-r" style={{ width: `${Math.max(0.5, (d.value / max) * 100)}%`, background: color(1) }} /></div>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

const STATUS_FILL = { good: "var(--good)", info: "var(--primary)", warn: "var(--warn)", bad: "var(--bad)", neutral: "var(--line-strong)" };
export function SplitChart({ title, description, parts, className, head }: { title: string; description?: string; parts: { label: string; value: number; tone: keyof typeof STATUS_FILL; href?: string }[]; className?: string; head: [string, string] }) {
  const { f } = useI18n();
  const total = parts.reduce((s, p) => s + p.value, 0);
  const share = (n: number) => f.percent(total ? Math.round((n / total) * 100) : 0);
  return (
    <ChartCard {...{ title, description, className }} empty={!total} table={<ValueTable head={head} rows={parts.map((p) => [p.label, f.number(p.value)])} />}>
      <div className="flex h-3 gap-0.5" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(", ")}>
        {parts.filter((p) => p.value).map((p) => <div key={p.label} title={`${p.label}: ${p.value} (${share(p.value)})`} className="rounded-[3px] first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, minWidth: 4, background: STATUS_FILL[p.tone] }} />)}
      </div>
      <ul className="mt-4 grid gap-2">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: STATUS_FILL[p.tone] }} />
            {p.href ? <Link href={p.href} className="hover:underline">{p.label}</Link> : p.label}
            <span className="ml-auto font-medium tabular-nums">{f.number(p.value)}</span><span className="w-11 text-right text-[13px] text-muted tabular-nums">{share(p.value)}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
