"use client";

import { LoaderCircle, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "./i18n";
import { inputClass, selectClass, type Option } from "./ui/field";

export type Filter = { key: string; label: string; options: Option[] };

/** Writes the filters into the address, so a filtered list can be bookmarked, shared and exported. */
export function FilterBar({ search, filters = [], dates, keep = [], children }: { search?: string; filters?: Filter[]; /** Values to show when the address has none. */ dates?: boolean | { from: string; to: string }; keep?: string[]; children?: React.ReactNode }) {
  const { t } = useI18n();
  const router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const [pending, start] = useTransition();
  const urlQ = params.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  const typed = useRef(urlQ);

  const apply = (change: Record<string, string>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
    next.delete("page");
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  useEffect(() => {
    if (q === typed.current) return;
    const timer = setTimeout(() => { typed.current = q; apply({ q }); }, 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing may trigger a search
  }, [q]);

  const active = [...params.keys()].filter((k) => !["page", "sort", "dir", ...keep].includes(k) && params.get(k));
  const reset = () => {
    typed.current = ""; setQ("");
    const next = new URLSearchParams(keep.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])));
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  const shown = (k: "from" | "to") => params.get(k) ?? (typeof dates === "object" ? dates[k] : "");
  return (
    <div className="no-print flex flex-wrap items-center gap-2 p-3 md:px-5">
      {search && (
        <div className="relative w-full sm:w-72">
          {pending ? <LoaderCircle className="absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted" /> : <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />}
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={search} aria-label={search} className={cn(inputClass, "pl-9")} />
        </div>
      )}
      {filters.map((f) => (
        <select key={f.key} aria-label={f.label} value={params.get(f.key) ?? ""} onChange={(e) => apply({ [f.key]: e.target.value })}
          className={cn(selectClass, "w-[calc(50%-0.25rem)] sm:w-auto sm:max-w-48", params.get(f.key) && "border-primary bg-primary-soft text-primary-ink")}>
          <option value="">{f.label}</option>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ))}
      {dates && (["from", "to"] as const).map((k) => (
        <label key={k} className="flex w-[calc(50%-0.25rem)] items-center gap-2 text-[13px] text-muted sm:w-auto">
          {k === "from" ? t("From") : t("To")}
          <input type="date" key={shown(k)} defaultValue={shown(k)} onChange={(e) => { if (!e.target.value || e.target.value >= "1950") apply({ [k]: e.target.value }); }} className={cn(inputClass, "sm:w-36")} />
        </label>
      ))}
      {children}
      {active.length > 0 && <button type="button" onClick={reset} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-primary-ink hover:bg-hover"><X className="size-4" />{t("Clear filters")}</button>}
    </div>
  );
}
