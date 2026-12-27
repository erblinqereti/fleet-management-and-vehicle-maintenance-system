"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/server/action";
import { cn } from "@/lib/utils";
import { useI18n } from "./i18n";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { FieldErrors } from "./ui/field";

export type Action = (form: FormData) => Promise<ActionResult>;
const Pending = createContext(false);

/** Runs a server action and reports the result. Input stays in place when the server rejects it. */
export function useAction(action: Action, onDone?: (r: Extract<ActionResult, { ok: true }>) => void) {
  const router = useRouter();
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [failure, setFailure] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  const run = (form: FormData) => start(async () => {
    let r: ActionResult;
    try { r = await action(form); } catch { r = { ok: false, error: t("No connection to the server. Check your network and try again.") }; }
    if (!r.ok) { setFailure(r); if (!r.fields) toast.error(r.error); return; }
    setFailure(null);
    if (r.message) toast.success(r.message);
    onDone?.(r);
    if (r.redirect) router.push(r.redirect);
  });
  return { run, pending, failure };
}

export function ActionForm({ action, onDone, children, className, confirmUnknown = true }: {
  action: Action; onDone?: (r: Extract<ActionResult, { ok: true }>) => void; children: React.ReactNode; className?: string; confirmUnknown?: boolean;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const { run, pending, failure } = useAction(action, onDone);
  // A message for a field that is not on screen would get lost, so it is shown above the buttons.
  const names = failure?.fields ? Object.keys(failure.fields) : [];
  return (
    <form ref={ref} noValidate className={className}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!pending) run(new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter)); }}>
      <Pending value={pending}>
        <FieldErrors value={failure?.fields ?? {}}>{children}</FieldErrors>
      </Pending>
      {failure && confirmUnknown && (
        <p role="alert" className="mt-4 rounded-lg bg-bad-soft px-3 py-2 text-[13px] font-medium text-bad-ink">
          {failure.error}{names.length === 1 && failure.fields![names[0]] !== failure.error ? ` ${failure.fields![names[0]]}` : ""}
        </p>
      )}
    </form>
  );
}

export function Submit({ children, className, ...p }: React.ComponentProps<typeof Button>) {
  const pending = useContext(Pending);
  return <Button type="submit" disabled={pending} className={className} {...p}>{pending && <LoaderCircle className="animate-spin" />}{children}</Button>;
}

/** Button → dialog → form, closed after saving. */
export function FormDialog({ trigger, title, description, action, children, submit, wide, danger, open: controlled, onOpenChange, onDone }: {
  trigger?: React.ReactNode; title: string; description?: React.ReactNode; action: Action; children?: React.ReactNode; submit: string; wide?: boolean; danger?: boolean;
  open?: boolean; onOpenChange?: (o: boolean) => void; onDone?: (r: Extract<ActionResult, { ok: true }>) => void;
}) {
  const { t } = useI18n();
  const [own, setOwn] = useState(false);
  const open = controlled ?? own, setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog {...{ trigger, title, description, wide, open }} onOpenChange={setOpen}>
      <ActionForm action={action} onDone={(r) => { setOpen(false); onDone?.(r); }}>
        <div className="grid gap-4">{children}</div>
        <div className={cn("flex justify-end gap-2", children && "mt-6")}>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
          <Submit variant={danger ? "danger" : "primary"}>{submit}</Submit>
        </div>
      </ActionForm>
    </Dialog>
  );
}

/** One-click action without a dialog. */
export function ActionButton({ action, values, children, ...p }: { action: Action; values: Record<string, string> } & Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const { run, pending } = useAction(action);
  return (
    <Button {...p} disabled={pending} onClick={() => { const f = new FormData(); Object.entries(values).forEach(([k, v]) => f.set(k, v)); run(f); }}>
      {pending && <LoaderCircle className="animate-spin" />}{children}
    </Button>
  );
}
export const Hidden = ({ values }: { values: Record<string, string | null | undefined> }) =>
  <>{Object.entries(values).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}</>;
