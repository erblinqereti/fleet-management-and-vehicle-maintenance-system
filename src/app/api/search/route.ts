import { getI18n } from "@/server/auth";
import { globalSearch } from "@/server/queries/lists";
import { guarded } from "@/server/route";
import { recordNo } from "@/lib/utils";

export type SearchHit = { href: string; title: string; detail: string };
export type SearchResult = { group: string; hits: SearchHit[] }[];

export const GET = (req: Request) => guarded(null, async (user) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json([]);
  const { t, f } = await getI18n();
  const r = await globalSearch(user, q);
  const out: SearchResult = [
    { group: t("Vehicles"), hits: r.vehicles.map((v) => ({ href: `/vehicles/${v.id}`, title: v.registration, detail: [`${v.manufacturer} ${v.model}`, v.vin, v.archivedAt && t("Archived")].filter(Boolean).join(" · ") })) },
    { group: t("Maintenance"), hits: r.maintenance.map(({ m, vehicle, category }) => ({ href: `/maintenance/${m.id}`, title: `${recordNo(m.number)} ${t(category)}`, detail: [vehicle.registration, f.date(m.serviceDate ?? m.scheduledDate), m.invoiceNumber].filter(Boolean).join(" · ") })) },
    { group: t("Expenses"), hits: r.expenses.map((e) => ({ href: `/expenses?view=list&q=${encodeURIComponent(e.invoice ?? e.description ?? "")}`, title: e.invoice ?? e.description ?? "", detail: `${f.date(e.date)} · ${f.money(e.amount)}` })) },
    { group: t("Service providers"), hits: r.providers.map((p) => ({ href: `/providers?q=${encodeURIComponent(p.name)}`, title: p.name, detail: p.phone ?? "" })) },
  ];
  return Response.json(out.filter((g) => g.hits.length));
});
