"use client";

import { Command } from "cmdk";
import { Check, ChevronsUpDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Plate } from "./bits";
import { useI18n } from "./i18n";
import { FieldShell, inputClass } from "./ui/field";

export type PickerVehicle = { id: string; registration: string; manufacturer: string; model: string; mileage: number; fuelType: string };

/** Searchable vehicle list: type part of the plate, brand or model. */
export function VehicleField({ name = "vehicleId", label, vehicles, value: controlled, defaultValue = "", onChange, required, emptyLabel, className }: {
  name?: string; label: string; vehicles: PickerVehicle[]; value?: string; defaultValue?: string; onChange?: (id: string) => void; required?: boolean; emptyLabel?: string; className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(defaultValue);
  const value = controlled ?? own;
  const selected = vehicles.find((v) => v.id === value);
  const choose = (id: string) => { setOwn(id); onChange?.(id); setOpen(false); };
  return (
    <FieldShell {...{ name, label, required, className }}>
      {({ id, "aria-invalid": invalid, "aria-describedby": described }) => (
        <Popover.Root open={open} onOpenChange={setOpen} modal>
          <input type="hidden" name={name} value={value} />
          <Popover.Trigger asChild>
            <button type="button" id={id} aria-invalid={invalid} aria-describedby={described} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} className={cn(inputClass, "flex items-center justify-between gap-2 text-left")}>
              {selected
                ? <span className="flex min-w-0 items-center gap-2"><Plate>{selected.registration}</Plate><span className="truncate">{selected.manufacturer} {selected.model}</span></span>
                : <span className={emptyLabel ? "" : "text-muted"}>{emptyLabel ?? t("Choose a vehicle")}</span>}
              <ChevronsUpDown className="size-4 shrink-0 text-muted" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content align="start" sideOffset={4} className="z-[60] w-(--radix-popover-trigger-width) min-w-72 animate-in overflow-hidden rounded-xl border bg-raised shadow-pop">
              <Command>
                <Command.Input autoFocus placeholder={t("Search by registration, brand or model")} className="w-full border-b bg-transparent px-3.5 py-3 text-base outline-none placeholder:text-muted md:text-sm" />
                <Command.List id={`${id}-list`} className="max-h-72 overflow-y-auto p-1.5">
                  <Command.Empty className="px-3 py-6 text-center text-muted">{t("No vehicle found")}</Command.Empty>
                  {emptyLabel && <Command.Item value={emptyLabel} onSelect={() => choose("")} className="cursor-pointer rounded-lg px-2.5 py-2 data-[selected=true]:bg-hover">{emptyLabel}</Command.Item>}
                  {vehicles.map((v) => (
                    <Command.Item key={v.id} value={`${v.registration} ${v.registration.replace(/[^\p{L}\p{N}]/gu, "")} ${v.manufacturer} ${v.model}`} onSelect={() => choose(v.id)}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 data-[selected=true]:bg-hover">
                      <Plate>{v.registration}</Plate><span className="truncate">{v.manufacturer} {v.model}</span>
                      {v.id === value && <Check className="ml-auto size-4 text-primary-ink" />}
                    </Command.Item>
                  ))}
                </Command.List>
              </Command>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </FieldShell>
  );
}
