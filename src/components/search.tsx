"use client";

import { Command } from "cmdk";
import { LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import type { SearchResult } from "@/app/api/search/route";
import { useI18n } from "./i18n";

export function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; groups: SearchResult } | null>(null);
  const term = q.trim();
  const busy = term.length >= 2 && found?.q !== term;

  useEffect(() => {
    if (term.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: abort.signal });
        setFound({ q: term, groups: r.ok ? await r.json() : [] });
      } catch { if (!abort.signal.aborted) setFound({ q: term, groups: [] }); }
    }, 180);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [term]);

  const groups = term.length >= 2 ? (found?.groups ?? []) : [];
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQ(""); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade bg-[#0a1836]/45" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[8vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 animate-in overflow-hidden rounded-2xl border bg-raised shadow-pop">
          <Dialog.Title className="sr-only">{t("Search")}</Dialog.Title>
          <Command shouldFilter={false} loop>
            <div className="flex items-center gap-3 border-b px-4">
              {busy ? <LoaderCircle className="size-4 animate-spin text-muted" /> : <Search className="size-4 text-muted" />}
              <Command.Input value={q} onValueChange={setQ} placeholder={t("Registration, VIN, invoice, service provider…")} className="h-13 w-full bg-transparent text-base outline-none placeholder:text-muted" />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              {groups.map((g) => (
                <Command.Group key={g.group} heading={g.group} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:text-muted">
                  {g.hits.map((h, i) => (
                    <Command.Item key={h.href + i} value={`${g.group}${h.href}${i}`} onSelect={() => { onOpenChange(false); setQ(""); router.push(h.href); }} className="cursor-pointer rounded-lg px-3 py-2 data-[selected=true]:bg-hover">
                      <span className="block font-medium">{h.title}</span><span className="block truncate text-[13px] text-muted">{h.detail}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
              {!groups.length && <p className="px-3 py-8 text-center text-muted">{term.length < 2 ? t("Type at least two characters") : busy ? t("Searching…") : t("Nothing found for “{q}”", { q: term })}</p>}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
