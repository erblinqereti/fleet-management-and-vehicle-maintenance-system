"use client";

import { useContext } from "react";
import { submitMileage } from "@/actions/vehicles";
import { FormDialog, Hidden } from "./form";
import { useI18n } from "./i18n";
import { CheckField, Field, FieldErrors } from "./ui/field";

function ConfirmJump() {
  const { t } = useI18n();
  return "confirmed" in useContext(FieldErrors) ? <CheckField name="confirmed" label={t("The number is correct")} /> : null;
}
export function MileageFields({ vehicleId, current, today, canCorrect, qrToken }: { vehicleId: string; current: number; today: string; canCorrect?: boolean; qrToken?: string }) {
  const { t, f } = useI18n();
  return (
    <>
      <Hidden values={{ vehicleId, qrToken }} />
      <Field name="reading" label={t("Odometer reading")} hint={t("Last reading: {km}", { km: f.km(current) })} suffix="km" inputMode="numeric" autoComplete="off" autoFocus required />
      <ConfirmJump />
      <Field name="readingDate" type="date" label={t("Date")} defaultValue={today} max={today} required />
      {canCorrect && <CheckField name="correction" label={t("Correct a wrong reading")} hint={t("Accepts a lower number, for example after a typing error or a new odometer.")} />}
    </>
  );
}
export function MileageDialog({ trigger, ...p }: { trigger: React.ReactNode; vehicleId: string; current: number; today: string; canCorrect?: boolean }) {
  const { t } = useI18n();
  return <FormDialog trigger={trigger} title={t("Update mileage")} action={submitMileage} submit={t("Save")}><MileageFields {...p} /></FormDialog>;
}
