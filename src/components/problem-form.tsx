"use client";

import Link from "next/link";
import { useState } from "react";
import { reportProblem, reviewProblem } from "@/actions/records";
import { LABELS, PRIORITIES, PROBLEM_CATEGORIES } from "@/lib/constants";
import { FileField } from "./dialogs";
import { ActionForm, Hidden, Submit } from "./form";
import { useI18n } from "./i18n";
import { VehicleField, type PickerVehicle } from "./picker";
import { Button } from "./ui/button";
import { Field, SelectField, TextareaField } from "./ui/field";

export function ProblemForm({ vehicles, vehicleId, fixed, qrToken, cancel }: { vehicles?: PickerVehicle[]; vehicleId?: string; fixed?: { id: string; mileage: number }; qrToken?: string; cancel?: string }) {
  const { t, f } = useI18n();
  const [chosen, setChosen] = useState(vehicleId ?? (vehicles?.length === 1 ? vehicles[0].id : ""));
  const last = fixed?.mileage ?? vehicles?.find((v) => v.id === chosen)?.mileage;
  return (
    <ActionForm action={reportProblem} className="grid gap-4">
      <Hidden values={{ vehicleId: fixed?.id, qrToken }} />
      {vehicles && <VehicleField label={t("Vehicle")} vehicles={vehicles} value={chosen} onChange={setChosen} required />}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="category" label={t("What is wrong?")} placeholder={t("Choose")} options={PROBLEM_CATEGORIES.map((c) => ({ value: c, label: t(LABELS.problem[c]) }))} required />
        <SelectField name="priority" label={t("How urgent is it?")} defaultValue="medium" options={[{ value: "low", label: t("Low: can wait for the next service") }, { value: "medium", label: t("Medium: check it soon") }, { value: "high", label: t("High: needs attention this week") }, { value: "critical", label: t("Critical: not safe to drive") }]} required />
      </div>
      <TextareaField name="description" label={t("Describe the problem")} placeholder={t("When does it happen? What do you see, hear or feel?")} rows={4} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="mileage" label={t("Current mileage")} suffix="km" inputMode="numeric" hint={last !== undefined ? t("Last reading: {km}", { km: f.km(last) }) : undefined} />
        <FileField name="photos" label={t("Photos")} accept="image/jpeg,image/png,image/webp" multiple hint={t("Up to 5 photos")} />
      </div>
      <div className="flex justify-end gap-2">{cancel && <Button asChild variant="secondary"><Link href={cancel}>{t("Cancel")}</Link></Button>}<Submit>{t("Send report")}</Submit></div>
    </ActionForm>
  );
}

export function ReviewForm({ id, status, priority, note }: { id: string; status: string; priority: string; note: string | null }) {
  const { t } = useI18n();
  return (
    <ActionForm action={reviewProblem} className="grid gap-4">
      <Hidden values={{ id }} />
      <SelectField name="status" label={t("Status")} defaultValue={status === "converted" ? "in_review" : status} options={(["open", "in_review", "resolved", "dismissed"] as const).map((s) => ({ value: s, label: t(LABELS.problemStatus[s]) }))} />
      <SelectField name="priority" label={t("Priority")} defaultValue={priority} options={PRIORITIES.map((p) => ({ value: p, label: t(LABELS.priority[p]) }))} />
      <TextareaField name="resolutionNote" label={t("Answer to the reporter")} defaultValue={note ?? ""} />
      <Submit className="justify-self-start">{t("Save")}</Submit>
    </ActionForm>
  );
}
