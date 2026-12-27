import { Car, Download, LayoutGrid, List, Plus, QrCode, Upload } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader, Plate, VehicleBadge } from "@/components/bits";
import { FilterBar } from "@/components/filter-bar";
import { DataTable, Pagination, withParams } from "@/components/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HealthPill } from "@/components/health";
import { FUEL_TYPES, LABELS, VEHICLE_CATEGORIES, VEHICLE_STATUSES } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { cn, param } from "@/lib/utils";
import { getI18n, requireUser, vehicleScope } from "@/server/auth";
import { getFleetState, loadFleetState } from "@/server/queries/fleet";
import { listVehicles, PAGE_SIZE, vehicleFilterOptions } from "@/server/queries/lists";

export async function generateMetadata() { return { title: (await getI18n()).t("Vehicles") }; }

export default async function VehiclesPage({ searchParams }: PageProps<"/vehicles">) {
  const user = await requireUser();
  const sp = await searchParams;
  const manage = can(user, "vehicles.manage"), staff = can(user, "vehicles.viewAll");
  const [{ t, f }, { rows, total, page }, options, state] = await Promise.all([
    getI18n(), listVehicles(user, sp), staff ? vehicleFilterOptions() : null, staff ? getFleetState() : loadFleetState(vehicleScope(user)),
  ]);
  const overdue = new Map<string, number>();
  for (const r of state.reminders) if (r.state === "overdue") overdue.set(r.vehicleId, (overdue.get(r.vehicleId) ?? 0) + 1);
  const outdated = new Set(state.outdated.map((o) => o.vehicleId));
  const grid = param(sp, "view") === "grid", brand = param(sp, "brand");
  const opts = (values: readonly string[], labels: Record<string, string>) => values.map((v) => ({ value: v, label: t(labels[v]) }));
  const filtered = Object.keys(sp).some((k) => !["view", "sort", "dir", "page"].includes(k) && param(sp, k));
  const empty = filtered
    ? <EmptyState icon={Car} title={t("No vehicle matches these filters")} />
    : <EmptyState icon={Car} title={staff ? t("No vehicles yet") : t("No vehicle is assigned to you")} action={manage && <div className="flex gap-2"><Button asChild><Link href="/vehicles/new"><Plus />{t("Add vehicle")}</Link></Button><Button asChild variant="secondary"><Link href="/vehicles/import">{t("Import from Excel")}</Link></Button></div>} />;

  return (
    <>
      <PageHeader title={t("Vehicles")} description={t("{n} vehicles", { n: total })} actions={manage && (
        <>
          <Button asChild variant="secondary"><Link href="/vehicles/qr"><QrCode />{t("QR labels")}</Link></Button>
          <Button asChild variant="secondary"><Link href="/vehicles/import"><Upload />{t("Import")}</Link></Button>
          <Button asChild variant="secondary"><a href={`/api/reports/fleet${withParams(sp, { format: "xlsx", page: undefined, view: undefined })}`} download><Download />{t("Export")}</a></Button>
          <Button asChild><Link href="/vehicles/new"><Plus />{t("Add vehicle")}</Link></Button>
        </>)} />
      <Card className="overflow-hidden">
        <FilterBar search={t("Registration, brand, VIN or driver")} keep={["view"]} filters={[
          { key: "status", label: t("Status"), options: opts(VEHICLE_STATUSES, LABELS.vehicleStatus) },
          ...(options ? [
            { key: "brand", label: t("Brand"), options: options.brands.map((b) => ({ value: b, label: b })) },
            { key: "model", label: t("Model"), options: [...new Set(options.models.filter((m) => !brand || m.manufacturer === brand).map((m) => m.model))].map((m) => ({ value: m, label: m })) },
            { key: "department", label: t("Department"), options: options.departments.map((d) => ({ value: d.id, label: t(d.name) })) },
            { key: "category", label: t("Category"), options: opts(VEHICLE_CATEGORIES, LABELS.vehicleCategory) },
            { key: "fuel", label: t("Fuel"), options: opts(FUEL_TYPES, LABELS.fuel) },
            { key: "archived", label: t("Active vehicles"), options: [{ value: "1", label: t("Archived vehicles") }] },
          ] : []),
        ]}>
          <div className="ml-auto flex rounded-lg border p-0.5">
            {([["list", List, t("List")], ["grid", LayoutGrid, t("Cards")]] as const).map(([id, Icon, label]) => (
              <Link key={id} scroll={false} href={withParams(sp, { view: id === "grid" ? "grid" : undefined })} aria-label={label} aria-current={(id === "grid") === grid || undefined} className={cn("rounded-md p-1.5", (id === "grid") === grid ? "bg-primary-soft text-primary-ink" : "text-muted hover:text-ink")}><Icon className="size-4" /></Link>
            ))}
          </div>
        </FilterBar>
        {grid && rows.length ? (
          <ul className="grid gap-4 border-t p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {rows.map(({ v, driver }) => (
              <li key={v.id}>
                <Link href={`/vehicles/${v.id}`} className="block overflow-hidden rounded-xl border transition-colors hover:border-line-strong">
                  <div className="flex h-36 items-center justify-center bg-bg text-line-strong">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private file, resized by our own route */}
                    {v.imageFileId ? <img src={`/api/files/${v.imageFileId}?size=small`} alt="" loading="lazy" className="size-full object-cover" /> : <Car className="size-12" strokeWidth={1.25} aria-hidden />}
                  </div>
                  <div className="grid gap-2 p-3.5">
                    <div className="flex items-center justify-between gap-2"><Plate>{v.registration}</Plate><HealthPill health={state.health.get(v.id)} /></div>
                    <p className="truncate font-medium">{v.manufacturer} {v.model}</p>
                    <div className="flex items-center justify-between gap-2 text-[13px] text-muted"><span className="tabular-nums">{f.km(v.currentMileage)}</span><VehicleBadge status={v.status} t={t} /></div>
                    <p className="truncate text-[13px] text-muted">{driver ?? t("No driver")}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <DataTable t={t} sp={sp} rows={rows} rowKey={(r) => r.v.id} href={(r) => `/vehicles/${r.v.id}`} empty={empty} columns={[
            { key: "registration", header: t("Registration no."), sort: true, cell: ({ v }) => <Plate>{v.registration}</Plate> },
            { key: "vehicle", header: t("Vehicle"), sort: true, cell: ({ v }) => <><span className="font-medium">{v.manufacturer} {v.model}</span><span className="block text-[13px] text-muted">{[v.year, t(LABELS.fuel[v.fuelType])].filter(Boolean).join(" · ")}</span></> },
            { key: "status", header: t("Status"), sort: true, cell: ({ v }) => <div className="flex flex-wrap items-center gap-1.5"><VehicleBadge status={v.status} t={t} />{!!overdue.get(v.id) && <span className="text-[13px] font-medium text-bad-ink">{t("{n} overdue", { n: overdue.get(v.id)! })}</span>}</div> },
            { key: "mileage", header: t("Mileage"), sort: true, right: true, hide: "sm", cell: ({ v }) => <>{f.km(v.currentMileage)}{outdated.has(v.id) && !v.archivedAt && <span className="block text-[13px] text-warn-ink">{t("Needs updating")}</span>}</> },
            { key: "department", header: t("Department"), sort: true, hide: "lg", cell: (r) => r.department ? t(r.department) : "–" },
            { key: "driver", header: t("Driver"), sort: true, hide: "md", cell: (r) => r.driver ?? "–" },
            { key: "health", header: t("Health"), right: true, hide: "md", cell: ({ v }) => <HealthPill health={state.health.get(v.id)} /> },
          ]} />
        )}
        <Pagination {...{ page, total, sp, t }} size={PAGE_SIZE} />
      </Card>
    </>
  );
}
