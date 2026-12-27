import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import type { T } from "@/lib/i18n";
import { cn, param, type SearchParams } from "@/lib/utils";

export type TableColumn<R> = {
  key: string; header: string; cell: (row: R) => React.ReactNode;
  /** Sortable when the query accepts this key. */
  sort?: boolean; right?: boolean; hide?: "sm" | "md" | "lg" | "xl"; className?: string;
};
const HIDE = { sm: "max-sm:hidden", md: "max-md:hidden", lg: "max-lg:hidden", xl: "max-xl:hidden" };

export function withParams(sp: SearchParams, change: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...change })) { const s = Array.isArray(v) ? v[0] : v; if (s) q.set(k, s); }
  return `?${q}`;
}

/**
 * On phones every row becomes a small card and the header a strip of sort links, so nothing is cut off.
 * Sorting and paging live in the address, and the database does the work. That keeps lists fast at any size.
 */
export function DataTable<R>({ columns, rows, rowKey, href, sp = {}, t, empty }: {
  columns: TableColumn<R>[]; rows: R[]; rowKey: (r: R) => string; href?: (r: R) => string; sp?: SearchParams; t: T; empty: React.ReactNode;
}) {
  if (!rows.length) return <>{empty}</>;
  const sort = param(sp, "sort"), desc = param(sp, "dir") === "desc";
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left max-sm:block">
        <thead className="max-sm:block">
          <tr className="border-y bg-bg/70 text-[13px] text-muted max-sm:flex max-sm:overflow-x-auto max-sm:px-2">
            {columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort === c.key ? (desc ? "descending" : "ascending") : undefined}
                className={cn("px-3 py-2 font-medium whitespace-nowrap first:pl-5 last:pr-5", c.right && "text-right", c.hide && HIDE[c.hide], !c.sort && "max-sm:hidden")}>
                {c.sort ? (
                  <Link scroll={false} className="inline-flex items-center gap-1 rounded hover:text-ink" href={withParams(sp, { sort: c.key, dir: sort === c.key && !desc ? "desc" : undefined, page: undefined })}
                    title={t("Sort by {column}", { column: c.header })}>
                    {c.header}{sort === c.key && (desc ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />)}
                  </Link>
                ) : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map((r) => (
            <tr key={rowKey(r)} className="relative border-b transition-colors last:border-0 hover:bg-hover/70 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:px-4 max-sm:py-3">
              {columns.map((c, i) => (
                <td key={c.key} className={cn("px-3 py-2.5 align-middle first:pl-5 last:pr-5 max-sm:w-auto max-sm:max-w-full max-sm:min-w-0 max-sm:p-0! max-sm:empty:hidden max-sm:last:ml-auto", c.right && "text-right tabular-nums whitespace-nowrap max-sm:ml-auto", c.hide && HIDE[c.hide], c.className)}>
                  {i === 0 && href ? <Link href={href(r)} className="outline-offset-4 after:absolute after:inset-0">{c.cell(r)}</Link> : c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, total, size, sp, t }: { page: number; total: number; size: number; sp: SearchParams; t: T }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (!total) return null;
  const go = (n: number, label: string, icon: React.ReactNode, off: boolean) => off
    ? <span className="rounded-lg border p-2 text-muted opacity-40" aria-hidden>{icon}</span>
    : <Link scroll={false} href={withParams(sp, { page: n > 1 ? String(n) : undefined })} aria-label={label} className="rounded-lg border p-2 hover:bg-hover">{icon}</Link>;
  return (
    <div className="flex items-center justify-between gap-4 border-t px-5 py-3 text-[13px] text-muted">
      <span className="tabular-nums">{t("{from}–{to} of {total}", { from: Math.min(total, (page - 1) * size + 1), to: Math.min(total, page * size), total })}</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          {go(page - 1, t("Previous page"), <ChevronLeft className="size-4" />, page <= 1)}
          <span className="tabular-nums">{t("Page {page} of {pages}", { page, pages })}</span>
          {go(page + 1, t("Next page"), <ChevronRight className="size-4" />, page >= pages)}
        </div>
      )}
    </div>
  );
}
