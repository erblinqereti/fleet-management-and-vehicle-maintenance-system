import { FileText, History, ReceiptText, Wrench } from "lucide-react";
import Link from "next/link";
import { LABELS, type AuditAction, type AuditEntity } from "@/lib/constants";
import type { Formatter } from "@/lib/format";
import type { T } from "@/lib/i18n";
import { dateState, type Thresholds } from "@/lib/reminders";
import { cn, fileSize, recordNo, type SearchParams } from "@/lib/utils";
import type { ActivityRow, CostRow, DocumentRow, MaintenanceRow, ProblemRow } from "@/server/queries/lists";
import { EmptyState, MaintenanceBadge, Plate, PriorityBadge, ProblemBadge } from "./bits";
import { DocumentRowMenu, ExpenseRowMenu } from "./dialogs";
import type { PickerVehicle } from "./picker";
import { DataTable, type TableColumn } from "./table";

type Ctx = { t: T; f: Formatter; sp?: SearchParams; showVehicle?: boolean; empty?: React.ReactNode };

export function MaintenanceTable({ rows, t, f, sp, showVehicle = true, compact, empty }: Ctx & { rows: MaintenanceRow[]; compact?: boolean }) {
  const columns: TableColumn<MaintenanceRow>[] = [
    { key: "date", header: t("Date"), sort: true, className: "whitespace-nowrap", cell: ({ m }) => f.date(m.serviceDate ?? m.scheduledDate) },
    { key: "vehicle", header: t("Vehicle"), sort: true, cell: ({ vehicle: v }) => <div className="flex items-center gap-2.5"><Plate>{v.registration}</Plate><span className="hidden xl:inline">{v.manufacturer} {v.model}</span></div> },
    { key: "category", header: t("Service"), sort: true, className: "max-w-80", cell: ({ m, category }) => <><span className="font-medium">{t(category)}</span>{m.description && <span className="block truncate text-[13px] text-muted">{m.description}</span>}</> },
    { key: "mileage", header: t("Mileage"), sort: true, right: true, hide: "md", cell: ({ m }) => (m.mileage === null ? "–" : f.km(m.mileage)) },
    { key: "provider", header: t("Service provider"), sort: true, hide: "lg", cell: ({ provider, m }) => provider ?? m.mechanic ?? "–" },
    { key: "status", header: t("Status"), sort: true, cell: ({ m }) => <MaintenanceBadge status={m.status} t={t} /> },
    { key: "cost", header: t("Cost"), sort: true, right: true, cell: ({ m }) => (m.status === "completed" ? f.money(m.totalCost) : "–") },
    { key: "number", header: t("No."), sort: true, hide: "xl", right: true, cell: ({ m }) => <span className="text-muted">{recordNo(m.number)}</span> },
  ];
  return <DataTable t={t} sp={sp} rows={rows} rowKey={(r) => r.m.id} href={(r) => `/maintenance/${r.m.id}`} columns={columns.filter((c) => (showVehicle || c.key !== "vehicle") && !(compact && ["provider", "number"].includes(c.key))).map((c) => (compact ? { ...c, sort: false } : c))} empty={empty ?? <EmptyState icon={Wrench} title={t("No maintenance records")} />} />;
}

export function CostTable({ rows, t, f, sp, showVehicle = true, empty, edit }: Ctx & { rows: CostRow[]; edit?: { vehicles: PickerVehicle[]; providers: { id: string; name: string }[]; today: string } }) {
  const columns: TableColumn<CostRow>[] = [
    { key: "date", header: t("Date"), sort: true, className: "whitespace-nowrap", cell: (r) => f.date(r.c.date) },
    { key: "vehicle", header: t("Vehicle"), sort: true, cell: (r) => r.registration ? <Plate>{r.registration}</Plate> : <span className="text-muted">{t("Whole fleet")}</span> },
    { key: "category", header: t("Type"), sort: true, cell: (r) => <span className="font-medium">{t(LABELS.expense[r.c.category])}</span> },
    { key: "description", header: t("Description"), hide: "md", className: "max-w-96", cell: (r) => r.c.source === "maintenance"
      ? <Link href={`/maintenance/${r.c.sourceId}`} className="text-primary-ink hover:underline">{t(r.service ?? "Maintenance")}</Link> : <span className="block truncate">{r.description ?? "–"}{r.expense?.liters ? ` · ${f.number(r.expense.liters)} L` : ""}</span> },
    { key: "invoice", header: t("Invoice no."), hide: "lg", cell: (r) => r.invoice ?? "–" },
    { key: "amount", header: t("Amount"), sort: true, right: true, cell: (r) => <span className="font-medium">{f.money(r.c.amount)}</span> },
    { key: "menu", header: "", className: "w-12 py-1 max-sm:ml-auto", cell: (r) => (r.expense && edit ? <ExpenseRowMenu expense={r.expense} {...edit} /> : null) },
  ];
  return <DataTable t={t} sp={sp} rows={rows} rowKey={(r) => r.c.sourceId + r.c.category} columns={columns.filter((c) => (showVehicle || c.key !== "vehicle") && (edit || c.key !== "menu"))} empty={empty ?? <EmptyState icon={ReceiptText} title={t("No expenses")} />} />;
}

export function ExpiryText({ date, today, thresholds, f }: { date: string | null; today: string; thresholds: Thresholds; f: Formatter }) {
  if (!date) return <span className="text-muted">–</span>;
  const s = dateState(date, today, thresholds);
  return <span className={cn("whitespace-nowrap", s === "overdue" ? "font-medium text-bad-ink" : s === "due_soon" && "font-medium text-warn-ink")}>{f.date(date)}</span>;
}

export function DocumentTable({ rows, t, f, sp, showVehicle = true, empty, today, thresholds }: Ctx & { rows: DocumentRow[]; today: string; thresholds: Thresholds }) {
  const columns: TableColumn<DocumentRow>[] = [
    { key: "title", header: t("Document"), sort: true, className: "max-w-80", cell: ({ d, file }) => <a href={`/api/files/${file.id}`} target="_blank" rel="noopener" className="flex items-center gap-3"><FileText className="size-5 shrink-0 text-primary-ink" aria-hidden /><span className="min-w-0"><span className="block truncate font-medium hover:underline">{d.title}</span><span className="block truncate text-[13px] text-muted">{file.name} · {fileSize(file.size)}</span></span></a> },
    { key: "vehicle", header: t("Vehicle"), sort: true, cell: ({ d, vehicle }) => <Link href={`/vehicles/${d.vehicleId}?tab=documents`}><Plate>{vehicle.registration}</Plate></Link> },
    { key: "type", header: t("Type"), sort: true, hide: "sm", cell: ({ d }) => t(LABELS.document[d.type]) },
    { key: "expires", header: t("Valid until"), sort: true, cell: ({ d }) => <ExpiryText date={d.expiresAt} {...{ today, thresholds, f }} /> },
    { key: "added", header: t("Uploaded"), sort: true, hide: "lg", cell: ({ d }) => <span className="whitespace-nowrap text-muted">{f.dateTime(d.createdAt)}</span> },
    { key: "menu", header: "", className: "w-12 py-1 max-sm:ml-auto", cell: ({ d }) => <DocumentRowMenu doc={{ id: d.id, type: d.type, title: d.title, expiresAt: d.expiresAt, notes: d.notes, fileId: d.fileId }} /> },
  ];
  return <DataTable t={t} sp={sp} rows={rows} rowKey={(r) => r.d.id} columns={showVehicle ? columns : columns.filter((c) => c.key !== "vehicle")} empty={empty ?? <EmptyState icon={FileText} title={t("No documents")} text={t("Upload insurance policies, certificates and invoices to keep them with the vehicle.")} />} />;
}

export function ProblemTable({ rows, t, f, sp, showVehicle = true, empty }: Ctx & { rows: ProblemRow[] }) {
  const columns: TableColumn<ProblemRow>[] = [
    { key: "date", header: t("Reported"), sort: true, className: "whitespace-nowrap", cell: ({ p }) => f.dateTime(p.createdAt) },
    { key: "vehicle", header: t("Vehicle"), sort: true, cell: ({ vehicle }) => <Plate>{vehicle.registration}</Plate> },
    { key: "category", header: t("Problem"), className: "max-w-96", cell: ({ p }) => <><span className="font-medium">{t(LABELS.problem[p.category])}</span><span className="block truncate text-[13px] text-muted">{p.description}</span></> },
    { key: "priority", header: t("Priority"), sort: true, cell: ({ p }) => <PriorityBadge priority={p.priority} t={t} /> },
    { key: "status", header: t("Status"), sort: true, cell: ({ p }) => <ProblemBadge status={p.status} t={t} /> },
    { key: "reporter", header: t("Reported by"), hide: "lg", cell: ({ reporter }) => reporter ?? "–" },
  ];
  return <DataTable t={t} sp={sp} rows={rows} rowKey={(r) => r.p.id} href={(r) => `/problems/${r.p.id}`} columns={showVehicle ? columns : columns.filter((c) => c.key !== "vehicle")} empty={empty} />;
}

const FIELD_NAMES: Record<string, string> = {
  currentMileage: "Mileage", status: "Status", insuranceExpiry: "Insurance until", registrationExpiry: "Registration until", inspectionExpiry: "Inspection until", totalCost: "Total", partsCost: "Parts", laborCost: "Labor",
  scheduledDate: "Date", scheduledTime: "Time", serviceDate: "Service date", mileage: "Mileage", description: "Description", registration: "Registration no.", model: "Model", manufacturer: "Manufacturer", driverName: "Driver", driverId: "Driver", departmentId: "Department",
  notes: "Notes", role: "Role", active: "Active", name: "Name", email: "Email", amount: "Amount", date: "Date", category: "Category", interval: "Interval", invoiceNumber: "Invoice no.", priority: "Priority", resolutionNote: "Answer to the reporter",
  nextServiceDate: "Next service date", nextServiceMileage: "Next service mileage", imageFileId: "Photo", vin: "VIN", year: "Year", purchasePrice: "Purchase price", purchaseDate: "Purchase date", engineSize: "Engine size", transmission: "Transmission", fuelType: "Fuel",
};
const STATUS_WORDS: Record<string, string> = { ...LABELS.vehicleStatus, ...LABELS.maintenanceStatus, ...LABELS.problemStatus, ...LABELS.priority, ...LABELS.role };

export function ActivityList({ rows, t, f }: { rows: ActivityRow[]; t: T; f: Formatter }) {
  if (!rows.length) return <EmptyState icon={History} title={t("No activity yet")} />;
  const show = (v: unknown) => {
    if (v === null || v === "") return "–";
    if (typeof v === "boolean") return v ? t("Yes") : t("No");
    const s = String(v);
    return /^\d{4}-\d\d-\d\d$/.test(s) ? f.date(s) : STATUS_WORDS[s] ? t(STATUS_WORDS[s]) : s.length > 60 ? s.slice(0, 60) + "…" : s;
  };
  return (
    <ol className="px-5 py-2">
      {rows.map((r) => {
        const changes = Object.entries(r.changes ?? {}).filter(([k]) => FIELD_NAMES[k]);
        const entity = LABELS.entity[r.entity as AuditEntity], action = LABELS.audit[r.action as AuditAction];
        return (
          <li key={r.id} className="relative border-l border-line py-2.5 pl-5 before:absolute before:top-4 before:-left-[4.5px] before:size-2 before:rounded-full before:bg-primary">
            <p><span className="font-medium">{r.userName}</span> {t(action)} {entity && t(entity)}{r.label && <span className="font-medium"> {r.label}</span>}</p>
            {changes.length > 0 && (
              <ul className="mt-0.5 text-[13px] text-muted">{changes.slice(0, 6).map(([k, [a, b]]) => <li key={k}>{t(FIELD_NAMES[k])}: {/Id$/.test(k) ? t("changed") : a === null ? show(b) : <>{show(a)} → {show(b)}</>}</li>)}</ul>
            )}
            <p className="text-[13px] text-muted">{f.dateTime(r.createdAt)}</p>
          </li>
        );
      })}
    </ol>
  );
}
