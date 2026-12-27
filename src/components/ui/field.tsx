"use client";

import { createContext, useContext, useId } from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "../i18n";

/** Server-side validation messages of the surrounding form, by field name. */
export const FieldErrors = createContext<Record<string, string>>({});

export const inputClass =
  "w-full min-w-0 rounded-lg border border-line-strong bg-card px-3 h-10 md:h-9 text-base md:text-sm text-ink placeholder:text-muted/80 transition-colors hover:border-muted/60 focus:border-primary focus:outline-2 focus:outline-offset-0 focus:outline-primary/25 aria-invalid:border-bad disabled:opacity-60";

type Base = { name: string; label: string; hint?: React.ReactNode; required?: boolean; className?: string };

export function FieldShell({ name, label, hint, required, className, children }: Base & { children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string; required?: boolean; name: string }) => React.ReactNode }) {
  const id = useId();
  const { t } = useI18n();
  const error = useContext(FieldErrors)[name];
  const note = error ?? hint;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink">
        {label}{required && <span className="text-bad-ink" title={t("Required")}> *</span>}
      </label>
      {children({ id, name, required, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} role={error ? "alert" : undefined} className={cn("mt-1 text-[13px]", error ? "font-medium text-bad-ink" : "text-muted")}>{note}</p>}
    </div>
  );
}

export function Field({ name, label, hint, required, className, suffix, ...input }: Base & { suffix?: string } & Omit<React.ComponentProps<"input">, "name">) {
  return (
    <FieldShell {...{ name, label, hint, required, className }}>
      {(p) => suffix
        ? <div className="relative"><input {...input} {...p} className={cn(inputClass, "pr-11")} /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] text-muted">{suffix}</span></div>
        : <input {...input} {...p} className={inputClass} />}
    </FieldShell>
  );
}

export function TextareaField({ name, label, hint, required, className, ...rest }: Base & Omit<React.ComponentProps<"textarea">, "name">) {
  return <FieldShell {...{ name, label, hint, required, className }}>{(p) => <textarea rows={3} {...rest} {...p} className={cn(inputClass, "h-auto py-2 md:h-auto")} />}</FieldShell>;
}

export type Option = { value: string; label: string };
export const selectClass = cn(inputClass, "appearance-none bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2216%22%20height=%2216%22%20fill=%22none%22%20stroke=%22%2378879f%22%20stroke-width=%222%22%3E%3Cpath%20d=%22m4%206%204%204%204-4%22/%3E%3C/svg%3E')] bg-[position:right_0.6rem_center] bg-no-repeat pr-8 text-ellipsis");

export function SelectField({ name, label, hint, required, className, options, placeholder, ...rest }: Base & { options: Option[]; placeholder?: string } & Omit<React.ComponentProps<"select">, "name">) {
  return (
    <FieldShell {...{ name, label, hint, required, className }}>
      {(p) => (
        <select {...rest} {...p} className={selectClass}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </FieldShell>
  );
}

export function CheckField({ name, label, hint, className, ...rest }: Base & Omit<React.ComponentProps<"input">, "name">) {
  const id = useId();
  const error = useContext(FieldErrors)[name];
  return (
    <div className={cn("flex gap-2.5", className)}>
      <input id={id} name={name} type="checkbox" {...rest} className="mt-0.5 size-[18px] shrink-0 accent-primary" />
      <label htmlFor={id} className="text-sm">{label}
        {(error ?? hint) && <span className={cn("block text-[13px]", error ? "text-bad-ink" : "text-muted")}>{error ?? hint}</span>}
      </label>
    </div>
  );
}
