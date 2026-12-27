"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "./i18n";
import { VehicleField, type PickerVehicle } from "./picker";
import { Field } from "./ui/field";

export function ReportFilters({ values, vehicles, period }: { values: Record<string, string>; vehicles: PickerVehicle[] | null; period: boolean }) {
  const { t } = useI18n();
  const router = useRouter(), pathname = usePathname();
  const [pending, start] = useTransition();
  const go = (change: Record<string, string>) => start(() => router.replace(`${pathname}?${new URLSearchParams(Object.entries({ ...values, ...change }).filter(([, v]) => v))}`, { scroll: false }));
  const date = (k: "from" | "to", label: string) => <Field key={k + values[k]} name={k} type="date" label={label} defaultValue={values[k]} onChange={(e) => { if (e.target.value >= "1950" && e.target.value !== values[k]) go({ [k]: e.target.value }); }} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy={pending}>
      {period && <>{date("from", t("From"))}{date("to", t("To"))}</>}
      {vehicles && <VehicleField label={t("Vehicle")} vehicles={vehicles} value={values.vehicle ?? ""} onChange={(id) => go({ vehicle: id })} emptyLabel={values.type === "vehicle" ? undefined : t("All vehicles")} className="sm:col-span-2" />}
    </div>
  );
}
