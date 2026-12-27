"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { addVehicle, editVehicle, findDuplicate } from "@/actions/vehicles";
import { FUEL_TYPES, LABELS, TRANSMISSIONS, VEHICLE_CATEGORIES, VEHICLE_STATUSES } from "@/lib/constants";
import { ActionForm, Hidden, Submit } from "./form";
import { useI18n } from "./i18n";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field, SelectField, TextareaField, type Option } from "./ui/field";

type Vehicle = Record<"id" | "manufacturer" | "model" | "registration" | "category" | "fuelType" | "status", string> & Partial<Record<
  "vin" | "engineSize" | "transmission" | "departmentId" | "driverId" | "driverName" | "purchaseDate" | "insuranceExpiry" | "registrationExpiry" | "inspectionExpiry" | "notes" | "imageFileId", string | null>> & { year?: number | null; purchasePrice?: number | null };

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-x-8 gap-y-3 border-b p-5 last:border-0 lg:grid-cols-[13rem_1fr]">
      <legend className="contents"><span className="block"><span className="block font-semibold text-navy">{title}</span>{text && <span className="mt-0.5 block text-[13px] font-normal text-muted">{text}</span>}</span></legend>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function ImageInput({ current }: { current?: string | null }) {
  const { t } = useI18n();
  const id = useId();
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const src = preview ?? (current && !removed ? `/api/files/${current}?size=small` : null);
  return (
    <div className="flex items-center gap-4 sm:col-span-2 xl:col-span-3">
      <div className="flex h-24 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-bg text-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- private file or local preview, not for the image optimizer */}
        {src ? <img src={src} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6" aria-hidden />}
      </div>
      <div>
        <div className="flex gap-2">
          <Button asChild variant="secondary" size="sm"><label htmlFor={id}>{src ? t("Replace photo") : t("Add photo")}</label></Button>
          {current && !removed && !preview && <Button variant="ghost" size="sm" onClick={() => setRemoved(true)}><Trash2 />{t("Remove")}</Button>}
        </div>
        <p className="mt-1.5 text-[13px] text-muted">{t("JPG, PNG or WebP, up to 10 MB")}</p>
        <input id={id} name="image" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); }} />
        {removed && !preview && <input type="hidden" name="removeImage" value="on" />}
      </div>
    </div>
  );
}

export function VehicleForm({ vehicle: v, departments, drivers, brands, today }: { vehicle?: Vehicle; departments: Option[]; drivers: Option[]; brands: string[]; today: string }) {
  const { t } = useI18n();
  const [duplicate, setDuplicate] = useState<Awaited<ReturnType<typeof findDuplicate>>>(null);
  const options = (values: readonly string[], labels: Record<string, string>) => values.map((x) => ({ value: x, label: t(labels[x]) }));
  return (
    <ActionForm action={v ? editVehicle : addVehicle}>
      <Hidden values={{ id: v?.id }} />
      <Card>
        <Section title={t("Vehicle")}>
          <Field name="registration" label={t("Registration no.")} defaultValue={v?.registration} autoFocus={!v} autoComplete="off" required className="[&_input]:uppercase"
            onBlur={async (e) => setDuplicate(await findDuplicate(e.target.value, v?.id).catch(() => null))}
            hint={duplicate && <span className="text-bad-ink">{t("Already used by")} <Link href={`/vehicles/${duplicate.id}`} target="_blank" className="font-medium underline">{duplicate.label}</Link>{duplicate.archived && ` (${t("Archived")})`}</span>} />
          <Field name="manufacturer" label={t("Manufacturer")} defaultValue={v?.manufacturer} list="brands" required />
          <datalist id="brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
          <Field name="model" label={t("Model")} defaultValue={v?.model} required />
          <SelectField name="fuelType" label={t("Fuel")} defaultValue={v?.fuelType ?? ""} placeholder={t("Choose")} options={options(FUEL_TYPES, LABELS.fuel)} required />
          <SelectField name="category" label={t("Category")} defaultValue={v?.category ?? "car"} options={options(VEHICLE_CATEGORIES, LABELS.vehicleCategory)} required />
          <SelectField name="status" label={t("Status")} defaultValue={v?.status ?? "operational"} options={options(VEHICLE_STATUSES, LABELS.vehicleStatus)} required />
          {!v && <><Field name="mileage" label={t("Current mileage")} suffix="km" inputMode="numeric" required /><Field name="mileageDate" type="date" label={t("Mileage read on")} defaultValue={today} max={today} /></>}
          <ImageInput current={v?.imageFileId} />
        </Section>
        <Section title={t("Technical details")}>
          <Field name="vin" label={t("VIN / chassis number")} defaultValue={v?.vin ?? ""} autoComplete="off" className="[&_input]:uppercase" />
          <Field name="year" label={t("Production year")} defaultValue={v?.year ?? ""} inputMode="numeric" />
          <Field name="engineSize" label={t("Engine size")} defaultValue={v?.engineSize ?? ""} placeholder="2.0 TDI" />
          <SelectField name="transmission" label={t("Transmission")} defaultValue={v?.transmission ?? ""} placeholder={t("Not specified")} options={options(TRANSMISSIONS, LABELS.transmission)} />
        </Section>
        <Section title={t("Assignment")} text={t("An assigned user sees this vehicle after signing in.")}>
          <SelectField name="departmentId" label={t("Department")} defaultValue={v?.departmentId ?? ""} placeholder={t("None")} options={departments} />
          <SelectField name="driverId" label={t("Driver with a login")} defaultValue={v?.driverId ?? ""} placeholder={t("None")} options={drivers} />
          <Field name="driverName" label={t("Driver without a login")} defaultValue={v?.driverName ?? ""} />
        </Section>
        <Section title={t("Expiry dates")} text={t("Reminders are created from these dates.")}>
          <Field name="insuranceExpiry" type="date" label={t("Insurance until")} defaultValue={v?.insuranceExpiry ?? ""} />
          <Field name="registrationExpiry" type="date" label={t("Registration until")} defaultValue={v?.registrationExpiry ?? ""} />
          <Field name="inspectionExpiry" type="date" label={t("Inspection until")} defaultValue={v?.inspectionExpiry ?? ""} />
        </Section>
        <Section title={t("Purchase and notes")}>
          <Field name="purchaseDate" type="date" label={t("Purchase date")} defaultValue={v?.purchaseDate ?? ""} />
          <Field name="purchasePrice" label={t("Purchase price")} inputMode="decimal" defaultValue={v?.purchasePrice ?? ""} />
          <TextareaField name="notes" label={t("Notes")} defaultValue={v?.notes ?? ""} className="sm:col-span-2 xl:col-span-3" />
        </Section>
      </Card>
      <div className="sticky bottom-0 mt-4 flex justify-end gap-2 bg-bg py-3">
        <Button asChild variant="secondary"><Link href={v ? `/vehicles/${v.id}` : "/vehicles"}>{t("Cancel")}</Link></Button>
        <Submit>{v ? t("Save changes") : t("Add vehicle")}</Submit>
      </div>
    </ActionForm>
  );
}
