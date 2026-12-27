"use client";

import { CalendarDays, CircleCheck, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { submitMaintenance } from "@/actions/maintenance";
import { LABELS } from "@/lib/constants";
import { addMonths, isDay } from "@/lib/dates";
import { parseAmount } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { DOCUMENT_ACCEPT, FileField, ProviderDialog } from "./dialogs";
import { ActionForm, Hidden, Submit } from "./form";
import { useI18n } from "./i18n";
import { VehicleField, type PickerVehicle } from "./picker";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field, FieldShell, SelectField, selectClass, TextareaField } from "./ui/field";

export type MaintenanceValues = {
  id?: string; vehicleId?: string; categoryId?: string; status: string; description?: string; scheduledDate?: string | null; scheduledTime?: string | null; serviceDate?: string | null; mileage?: number | null;
  partsCost?: number; laborCost?: number; totalCost?: number; providerId?: string | null; mechanic?: string | null; invoiceNumber?: string | null; nextServiceDate?: string | null; nextServiceMileage?: number | null; notes?: string | null; problemReportId?: string | null;
};
export type Interval = { categoryId: string; vehicleId: string | null; intervalKm: number | null; intervalMonths: number | null; enabled: boolean };

export function MaintenanceForm({ values: v, vehicles, categories, providers: initial, intervals, today, cancel }: {
  values: MaintenanceValues; vehicles: PickerVehicle[]; categories: { id: string; name: string; isRepair: boolean; appliesToElectric: boolean }[]; providers: { id: string; name: string }[]; intervals: Interval[]; today: string; cancel: string;
}) {
  const { t, f } = useI18n();
  const [done, setDone] = useState(v.status === "completed");
  const [vehicleId, setVehicle] = useState(v.vehicleId ?? "");
  const [categoryId, setCategory] = useState(v.categoryId ?? "");
  const [providers, setProviders] = useState(initial);
  const [providerId, setProvider] = useState(v.providerId ?? "");
  const [date, setDate] = useState(v.serviceDate ?? today);
  const [mileage, setMileage] = useState(v.mileage != null ? String(v.mileage) : "");
  const [parts, setParts] = useState(v.partsCost ? String(v.partsCost) : ""), [labor, setLabor] = useState(v.laborCost ? String(v.laborCost) : "");
  const [total, setTotal] = useState(v.totalCost ? String(v.totalCost) : "");
  const sum = (Number(parseAmount(parts)) || 0) + (Number(parseAmount(labor)) || 0);

  const vehicle = vehicles.find((x) => x.id === vehicleId);
  const usable = categories.filter((c) => c.id === v.categoryId || vehicle?.fuelType !== "electric" || c.appliesToElectric);
  const own = intervals.find((i) => i.categoryId === categoryId && i.vehicleId === vehicleId), rule = own ?? intervals.find((i) => i.categoryId === categoryId && !i.vehicleId);
  const km = Number(mileage.replace(/[\s.,]/g, "")) || null;
  const next = rule?.enabled ? [rule.intervalKm && km && f.km(km + rule.intervalKm), rule.intervalMonths && isDay(date) && f.date(addMonths(date, rule.intervalMonths))].filter(Boolean).join(` ${t("or")} `) : "";
  const group = (repair: boolean) => usable.filter((c) => c.isRepair === repair).map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>);

  return (
    <ActionForm action={submitMaintenance}>
      <Hidden values={{ id: v.id, problemReportId: v.problemReportId }} />
      <Card className="p-5">
        <div className="mb-5 inline-flex rounded-lg border bg-bg p-1" role="group" aria-label={t("Type of entry")}>
          {([[true, CircleCheck, t("Work is done")], [false, CalendarDays, t("Plan an appointment")]] as const).map(([value, Icon, label]) => (
            <button key={label} type="button" aria-pressed={done === value} onClick={() => setDone(value)} className={cn("flex items-center gap-2 rounded-md px-3 py-1.5 font-medium transition-colors", done === value ? "bg-card text-primary-ink shadow-card" : "text-muted hover:text-ink")}><Icon className="size-4" aria-hidden />{label}</button>))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <VehicleField label={t("Vehicle")} vehicles={vehicles} value={vehicleId} onChange={setVehicle} required className="lg:col-span-2" />
          <SelectFieldGroups name="categoryId" label={t("Maintenance category")} value={categoryId} onChange={setCategory} placeholder={t("Choose")} service={group(false)} repair={group(true)} />
          {done ? (
            <>
              <input type="hidden" name="status" value="completed" /><Hidden values={{ scheduledDate: v.scheduledDate, scheduledTime: v.scheduledTime }} />
              <Field name="serviceDate" type="date" label={t("Date of service")} value={date} onChange={(e) => setDate(e.target.value)} max={today} required />
              <Field name="mileage" label={t("Mileage at service")} suffix="km" inputMode="numeric" value={mileage} onChange={(e) => setMileage(e.target.value)} hint={vehicle && t("Last reading: {km}", { km: f.km(vehicle.mileage) })} required />
            </>
          ) : (
            <>
              <SelectField name="status" label={t("Status")} defaultValue={v.status === "completed" ? "scheduled" : v.status} options={(["scheduled", "in_progress", "postponed", "cancelled"] as const).map((s) => ({ value: s, label: t(LABELS.maintenanceStatus[s]) }))} />
              <Field name="scheduledDate" type="date" label={t("Date")} defaultValue={v.scheduledDate ?? ""} required /><Field name="scheduledTime" type="time" label={t("Time")} defaultValue={v.scheduledTime ?? ""} />
            </>
          )}
          <div className="flex items-start gap-2">
            <SelectField className="flex-1" name="providerId" label={t("Service provider")} placeholder={t("None")} value={providerId} onChange={(e) => setProvider(e.target.value)} options={providers.map((p) => ({ value: p.id, label: p.name }))} />
            <ProviderDialog trigger={<Button variant="secondary" size="icon" className="mt-[26px]" aria-label={t("Add service provider")} title={t("Add service provider")}><Plus /></Button>} onCreated={(p) => { setProviders([...providers, p]); setProvider(p.id); }} />
          </div>
          <TextareaField name="description" label={done ? t("Work performed") : t("Work to do")} defaultValue={v.description} className="sm:col-span-2 lg:col-span-3" />
        </div>
      </Card>
      {done && (
        <Card className="mt-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field name="partsCost" label={t("Parts cost")} inputMode="decimal" value={parts} onChange={(e) => setParts(e.target.value)} placeholder="0.00" /><Field name="laborCost" label={t("Labor cost")} inputMode="decimal" value={labor} onChange={(e) => setLabor(e.target.value)} placeholder="0.00" />
            <Field name="totalCost" label={t("Total cost")} inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder={sum ? sum.toFixed(2) : "0.00"} hint={!total && sum > 0 ? t("Parts and labor: {sum}", { sum: f.money(sum) }) : undefined} /><Field name="invoiceNumber" label={t("Invoice no.")} defaultValue={v.invoiceNumber ?? ""} />
          </div>
          <div className="mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Field name="nextServiceMileage" label={t("Next service at")} suffix="km" inputMode="numeric" defaultValue={v.nextServiceMileage ?? ""} /><Field name="nextServiceDate" type="date" label={t("Next service on")} defaultValue={v.nextServiceDate ?? ""} />
            <p className="self-center text-[13px] text-muted sm:col-span-2">{next ? <>{t("Leave both empty to use the interval. Next service:")} <strong className="font-semibold text-ink">{next}</strong></> : t("Fill in only when the workshop gave a date or mileage. Otherwise the configured interval applies.")}</p>
          </div>
        </Card>
      )}
      <Card className="mt-4 grid gap-4 p-5 sm:grid-cols-2">
        <Field name="mechanic" label={t("Mechanic")} defaultValue={v.mechanic ?? ""} /><FileField label={t("Invoice or receipt")} accept={DOCUMENT_ACCEPT} multiple hint={t("PDF, image, Word or Excel, up to 10 MB")} />
        <TextareaField name="notes" label={t("Notes")} rows={2} defaultValue={v.notes ?? ""} className="sm:col-span-2" />
      </Card>
      <div className="sticky bottom-0 mt-4 flex justify-end gap-2 bg-bg py-3"><Button asChild variant="secondary"><Link href={cancel}>{t("Cancel")}</Link></Button><Submit>{done ? t("Save service") : t("Save appointment")}</Submit></div>
    </ActionForm>
  );
}

function SelectFieldGroups({ name, label, value, onChange, placeholder, service, repair }: { name: string; label: string; value: string; onChange: (v: string) => void; placeholder: string; service: React.ReactNode[]; repair: React.ReactNode[] }) {
  const { t } = useI18n();
  return <FieldShell {...{ name, label }} required>{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}><option value="">{placeholder}</option><optgroup label={t("Services")}>{service}</optgroup><optgroup label={t("Repairs")}>{repair}</optgroup></select>}</FieldShell>;
}
