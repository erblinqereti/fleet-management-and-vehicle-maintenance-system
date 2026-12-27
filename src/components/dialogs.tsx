"use client";

import { Archive, ArchiveRestore, CalendarClock, Ellipsis, Pencil, Play, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";
import { useState } from "react";
import { removeMaintenance, updateAppointment } from "@/actions/maintenance";
import { archiveProvider, deleteDocument, deleteExpense, editDocument, saveExpense, saveProvider, uploadDocument } from "@/actions/records";
import { archiveVehicle, changeVehicleStatus, deleteMileage, saveVehicleInterval } from "@/actions/vehicles";
import { DOCUMENT_TYPES, EXPENSE_CATEGORIES, LABELS, VEHICLE_STATUSES } from "@/lib/constants";
import { ActionButton, FormDialog, Hidden, type Action } from "./form";
import { useI18n } from "./i18n";
import { VehicleField, type PickerVehicle } from "./picker";
import { Button } from "./ui/button";
import { Field, FieldShell, inputClass, SelectField, TextareaField, type Option } from "./ui/field";
import { Menu, MenuItem } from "./ui/menu";

const useOptions = () => {
  const { t } = useI18n();
  return (values: readonly string[], labels: Record<string, string>): Option[] => values.map((v) => ({ value: v, label: t(labels[v]) }));
};

/** Asks before anything that can not be undone. */
export function ConfirmDialog({ trigger, title, text, action, values, submit, open, onOpenChange }: { trigger?: React.ReactNode; title: string; text: string; action: Action; values: Record<string, string>; submit: string; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  return <FormDialog {...{ trigger, title, action, submit, open, onOpenChange }} description={text} danger><Hidden values={values} /></FormDialog>;
}

export function FileField({ name = "file", label, accept, multiple, required, hint }: { name?: string; label: string; accept: string; multiple?: boolean; required?: boolean; hint?: string }) {
  return (
    <FieldShell {...{ name, label, required, hint }}>
      {(p) => <input type="file" {...p} accept={accept} multiple={multiple} className={`${inputClass} h-auto! py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-primary-ink`} />}
    </FieldShell>
  );
}
export const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx";

// ── Vehicles ────────────────────────────────────────────────────────────────
export function VehicleMenu({ id, status, archived, label }: { id: string; status: string; archived: boolean; label: string }) {
  const { t } = useI18n();
  const options = useOptions();
  const [open, setOpen] = useState<"status" | "archive" | null>(null);
  if (archived) return <ActionButton variant="secondary" action={archiveVehicle} values={{ id, restore: "1" }}><ArchiveRestore />{t("Restore vehicle")}</ActionButton>;
  return (
    <>
      <Menu trigger={<Button variant="secondary" size="icon" aria-label={t("More actions")}><Ellipsis /></Button>}>
        <MenuItem onSelect={() => setOpen("status")}><SlidersHorizontal />{t("Change status")}</MenuItem>
        <MenuItem danger onSelect={() => setOpen("archive")}><Archive />{t("Archive vehicle")}</MenuItem>
      </Menu>
      <FormDialog open={open === "status"} onOpenChange={(o) => setOpen(o ? "status" : null)} title={t("Change status")} action={changeVehicleStatus} submit={t("Save")}>
        <Hidden values={{ id }} /><SelectField name="status" label={t("Status")} defaultValue={status} options={options(VEHICLE_STATUSES, LABELS.vehicleStatus)} />
      </FormDialog>
      <ConfirmDialog open={open === "archive"} onOpenChange={(o) => setOpen(o ? "archive" : null)} title={t("Archive {name}?", { name: label })} text={t("The vehicle leaves all lists and reminders. Its history is kept, and you can restore it at any time.")} action={archiveVehicle} values={{ id }} submit={t("Archive vehicle")} />
    </>
  );
}

export function DeleteMileage({ id, reading }: { id: string; reading: string }) {
  const { t } = useI18n();
  return <ConfirmDialog trigger={<Button variant="ghost" size="icon" aria-label={t("Delete reading {km}", { km: reading })}><Trash2 /></Button>} title={t("Delete reading {km}?", { km: reading })} text={t("This can not be undone.")} action={deleteMileage} values={{ id }} submit={t("Delete")} />;
}

export function IntervalDialog({ vehicleId, categoryId, name, mode: initial, km, months, fleet }: { vehicleId: string; categoryId: string; name: string; mode: "default" | "custom" | "off"; km: number | null; months: number | null; fleet: string }) {
  const { t } = useI18n();
  const [mode, setMode] = useState(initial);
  return (
    <FormDialog trigger={<Button variant="ghost" size="icon" aria-label={t("Change interval for {name}", { name })}><Pencil /></Button>} title={name} description={t("Interval for this vehicle only")} action={saveVehicleInterval} submit={t("Save")}>
      <Hidden values={{ vehicleId, categoryId }} />
      <SelectField name="mode" label={t("Interval")} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} options={[{ value: "default", label: t("Fleet default ({value})", { value: fleet }) }, { value: "custom", label: t("Own interval") }, { value: "off", label: t("No reminders") }]} />
      {mode === "custom" && <div className="grid grid-cols-2 gap-4"><Field name="intervalKm" label={t("Every")} suffix="km" inputMode="numeric" defaultValue={km ?? ""} /><Field name="intervalMonths" label={t("Or every")} suffix={t("mo.")} inputMode="numeric" defaultValue={months ?? ""} /></div>}
    </FormDialog>
  );
}

// ── Maintenance ─────────────────────────────────────────────────────────────
export function AppointmentActions({ id, status, date }: { id: string; status: string; date: string | null }) {
  const { t } = useI18n();
  return (
    <>
      {status !== "in_progress" && <ActionButton variant="secondary" action={updateAppointment} values={{ id, status: "in_progress" }}><Play />{t("Start work")}</ActionButton>}
      {status !== "cancelled" && (
        <FormDialog trigger={<Button variant="secondary"><CalendarClock />{t("Postpone")}</Button>} title={t("Postpone appointment")} action={updateAppointment} submit={t("Postpone")}>
          <Hidden values={{ id, status: "postponed" }} /><Field name="date" type="date" label={t("New date")} defaultValue={date ?? ""} required />
        </FormDialog>
      )}
      {status === "cancelled"
        ? <ActionButton variant="secondary" action={updateAppointment} values={{ id, status: "scheduled" }}><CalendarClock />{t("Schedule again")}</ActionButton>
        : <ConfirmDialog trigger={<Button variant="secondary"><X />{t("Cancel appointment")}</Button>} title={t("Cancel this appointment?")} text={t("The record stays in the history as cancelled.")} action={updateAppointment} values={{ id, status: "cancelled" }} submit={t("Cancel appointment")} />}
    </>
  );
}
export function DeleteMaintenance({ id, number }: { id: string; number: string }) {
  const { t } = useI18n();
  return <ConfirmDialog trigger={<Button variant="ghost" size="icon" aria-label={t("Delete record")}><Trash2 /></Button>} title={t("Delete {name}?", { name: number })} text={t("The record, its costs, its odometer reading and its attachments are removed. This can not be undone.")} action={removeMaintenance} values={{ id }} submit={t("Delete")} />;
}

// ── Expenses ────────────────────────────────────────────────────────────────
type ExpenseValues = { id: string; vehicleId: string | null; category: string; date: string; amount: number; liters: number | null; description: string | null; providerId: string | null; invoiceNumber: string | null };
export function ExpenseDialog({ trigger, vehicles, vehicleId, providers, today, expense: e, open, onOpenChange }: { trigger?: React.ReactNode; vehicles?: PickerVehicle[]; vehicleId?: string; providers: { id: string; name: string }[]; today: string; expense?: ExpenseValues; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  const { t } = useI18n();
  const options = useOptions();
  const [category, setCategory] = useState(e?.category ?? "fuel");
  return (
    <FormDialog {...{ trigger, open, onOpenChange }} title={e ? t("Edit expense") : t("Add expense")} description={e ? undefined : t("Costs of a service belong in its maintenance record. They are added here automatically.")} action={saveExpense} submit={t("Save")}>
      <Hidden values={{ id: e?.id, ...(vehicles ? {} : { vehicleId }) }} />
      {vehicles && <VehicleField label={t("Vehicle")} vehicles={vehicles} defaultValue={e?.vehicleId ?? ""} emptyLabel={t("Whole fleet")} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="category" label={t("Type")} value={category} onChange={(x) => setCategory(x.target.value)} options={options(EXPENSE_CATEGORIES, LABELS.expense)} required />
        <Field name="date" type="date" label={t("Date")} defaultValue={e?.date ?? today} required />
        <Field name="amount" label={t("Amount")} inputMode="decimal" defaultValue={e?.amount ?? ""} required />
        {category === "fuel" ? <Field name="liters" label={t("Quantity")} suffix="L" inputMode="decimal" defaultValue={e?.liters ?? ""} /> : <Field name="invoiceNumber" label={t("Invoice no.")} defaultValue={e?.invoiceNumber ?? ""} />}
      </div>
      <SelectField name="providerId" label={t("Service provider")} placeholder={t("None")} defaultValue={e?.providerId ?? ""} options={providers.map((p) => ({ value: p.id, label: p.name }))} />
      <Field name="description" label={t("Description")} defaultValue={e?.description ?? ""} />
    </FormDialog>
  );
}
export function ExpenseRowMenu(p: { expense: ExpenseValues; vehicles: PickerVehicle[]; providers: { id: string; name: string }[]; today: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  return (
    <div className="relative z-10">
      <Menu trigger={<Button variant="ghost" size="icon" aria-label={t("More actions")}><Ellipsis /></Button>}>
        <MenuItem onSelect={() => setOpen("edit")}><Pencil />{t("Edit")}</MenuItem><MenuItem danger onSelect={() => setOpen("delete")}><Trash2 />{t("Delete")}</MenuItem>
      </Menu>
      {open === "edit" && <ExpenseDialog {...p} open onOpenChange={() => setOpen(null)} />}
      <ConfirmDialog open={open === "delete"} onOpenChange={() => setOpen(null)} title={t("Delete this expense?")} text={t("This can not be undone.")} action={deleteExpense} values={{ id: p.expense.id }} submit={t("Delete")} />
    </div>
  );
}

// ── Documents ───────────────────────────────────────────────────────────────
export function UploadDialog({ vehicles, vehicleId, maintenanceId, type: initial = "insurance", trigger }: { vehicles?: PickerVehicle[]; vehicleId?: string; maintenanceId?: string; type?: string; trigger?: React.ReactNode }) {
  const { t } = useI18n();
  const options = useOptions();
  const [type, setType] = useState(initial);
  return (
    <FormDialog trigger={trigger ?? <Button><Upload />{t("Upload document")}</Button>} title={t("Upload document")} action={uploadDocument} submit={t("Upload")}>
      <Hidden values={{ maintenanceId, ...(vehicles ? {} : { vehicleId }) }} />
      {vehicles && <VehicleField label={t("Vehicle")} vehicles={vehicles} required />}
      <FileField label={t("File")} accept={DOCUMENT_ACCEPT} hint={t("PDF, image, Word or Excel, up to 10 MB")} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="type" label={t("Type")} value={type} onChange={(e) => setType(e.target.value)} options={options(DOCUMENT_TYPES, LABELS.document)} required />
        <Field name="expiresAt" type="date" label={t("Valid until")} />
      </div>
      {["insurance", "registration", "inspection"].includes(type) && <p className="-mt-2 text-[13px] text-muted">{t("A later date also updates the expiry date of the vehicle.")}</p>}
      <Field name="title" label={t("Title")} hint={t("Leave empty to use the file name")} />
    </FormDialog>
  );
}
export function DocumentRowMenu({ doc }: { doc: { id: string; type: string; title: string; expiresAt: string | null; notes: string | null; fileId: string } }) {
  const { t } = useI18n();
  const options = useOptions();
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  return (
    <div className="relative z-10">
      <Menu trigger={<Button variant="ghost" size="icon" aria-label={t("More actions")}><Ellipsis /></Button>}>
        <MenuItem asChild><a href={`/api/files/${doc.fileId}?download=1`} download><Upload className="rotate-180" />{t("Download")}</a></MenuItem>
        <MenuItem onSelect={() => setOpen("edit")}><Pencil />{t("Edit")}</MenuItem><MenuItem danger onSelect={() => setOpen("delete")}><Trash2 />{t("Delete")}</MenuItem>
      </Menu>
      <FormDialog open={open === "edit"} onOpenChange={(o) => setOpen(o ? "edit" : null)} title={t("Edit document")} action={editDocument} submit={t("Save")}>
        <Hidden values={{ id: doc.id }} /><Field name="title" label={t("Title")} defaultValue={doc.title} required />
        <div className="grid gap-4 sm:grid-cols-2"><SelectField name="type" label={t("Type")} defaultValue={doc.type} options={options(DOCUMENT_TYPES, LABELS.document)} /><Field name="expiresAt" type="date" label={t("Valid until")} defaultValue={doc.expiresAt ?? ""} /></div>
        <TextareaField name="notes" label={t("Notes")} defaultValue={doc.notes ?? ""} />
      </FormDialog>
      <ConfirmDialog open={open === "delete"} onOpenChange={(o) => setOpen(o ? "delete" : null)} title={t("Delete {name}?", { name: doc.title })} text={t("The file is removed from the server. This can not be undone.")} action={deleteDocument} values={{ id: doc.id }} submit={t("Delete")} />
    </div>
  );
}

// ── Service providers ───────────────────────────────────────────────────────
type ProviderValues = { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null; archived: boolean };
export function ProviderDialog({ trigger, provider: p, open, onOpenChange, onCreated }: { trigger?: React.ReactNode; provider?: ProviderValues; open?: boolean; onOpenChange?: (o: boolean) => void; onCreated?: (p: { id: string; name: string }) => void }) {
  const { t } = useI18n();
  return (
    <FormDialog {...{ trigger, open, onOpenChange }} title={p ? t("Edit service provider") : t("Add service provider")} action={saveProvider} submit={t("Save")} onDone={(r) => r.data && onCreated?.(r.data as { id: string; name: string })}>
      <Hidden values={{ id: p?.id }} /><Field name="name" label={t("Name")} defaultValue={p?.name} required />
      <div className="grid gap-4 sm:grid-cols-2"><Field name="contactPerson" label={t("Contact person")} defaultValue={p?.contactPerson ?? ""} /><Field name="phone" type="tel" label={t("Phone")} defaultValue={p?.phone ?? ""} /></div>
      <Field name="email" type="email" label={t("Email")} defaultValue={p?.email ?? ""} /><Field name="address" label={t("Address")} defaultValue={p?.address ?? ""} /><TextareaField name="notes" label={t("Notes")} rows={2} defaultValue={p?.notes ?? ""} />
    </FormDialog>
  );
}
export function ProviderRowMenu({ provider }: { provider: ProviderValues }) {
  const { t } = useI18n();
  const [edit, setEdit] = useState(false);
  return (
    <div className="relative z-10 flex justify-end">
      <Button variant="ghost" size="icon" aria-label={t("Edit")} onClick={() => setEdit(true)}><Pencil /></Button>
      <ActionButton variant="ghost" size="icon" aria-label={provider.archived ? t("Restore") : t("Archive")} title={provider.archived ? t("Restore") : t("Archive")} action={archiveProvider} values={{ id: provider.id }}>{provider.archived ? <ArchiveRestore /> : <Archive />}</ActionButton>
      {edit && <ProviderDialog open onOpenChange={setEdit} provider={provider} />}
    </div>
  );
}
