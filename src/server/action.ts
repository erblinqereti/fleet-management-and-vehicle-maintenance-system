import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import type { Permission } from "../lib/permissions";
import { authorize, getI18n, type CurrentUser } from "./auth";
import { ActionError } from "./field-error";
import { UploadError } from "./storage";

export type ActionResult = { ok: true; message?: string; redirect?: string; data?: unknown } | { ok: false; error: string; fields?: Record<string, string> };
type Done = { message?: string; vars?: Record<string, string | number>; redirect?: string; data?: unknown } | void;

const UNIQUE: Record<string, [field: string, message: string]> = {
  vehicles_registration_uq: ["registration", "This registration number is already used by another vehicle"],
  vehicles_vin_uq: ["vin", "This VIN is already used by another vehicle"],
  users_email_uq: ["email", "This email address is already in use"],
  departments_name_uq: ["name", "This name is already in use"],
  maintenance_categories_name_uq: ["name", "This name is already in use"],
};

export function formToObject(form: FormData) {
  return Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")));
}
export const filesFrom = (form: FormData, name: string) => form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);

/** Turns any failure into a message that is safe to show. Unknown errors are logged and stay generic. */
export async function describeError(e: unknown): Promise<Extract<ActionResult, { ok: false }>> {
  const { t } = await getI18n();
  if (e instanceof ActionError) {
    return { ok: false, error: t(e.message), fields: e.fields && Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, t(v)])) };
  }
  if (e instanceof UploadError) return { ok: false, error: t(e.message), fields: { file: t(e.message) } };
  const pg = (e as { cause?: { code?: string; constraint?: string } }).cause;
  if (pg?.code === "23505" && pg.constraint && UNIQUE[pg.constraint]) {
    const [field, message] = UNIQUE[pg.constraint];
    return { ok: false, error: t(message), fields: { [field]: t(message) } };
  }
  if (pg?.code === "23503") return { ok: false, error: t("This record is linked to other records, so it can not be changed this way.") };
  console.error(e);
  return { ok: false, error: t("Something went wrong and nothing was saved. Please try again.") };
}

export async function parseForm<S extends z.ZodType>(schema: S, form: FormData): Promise<z.output<S>> {
  const parsed = schema.safeParse(formToObject(form));
  if (parsed.success) return parsed.data;
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "")] ??= issue.message;
  throw new ActionError("Please check the highlighted fields.", fields);
}

/** Every mutation goes through here: sign-in, permission, validation, error handling, then a refresh of all pages. */
export function action<S extends z.ZodType>(
  schema: S, permission: Permission | null, run: (user: CurrentUser, input: z.output<S>, form: FormData) => Promise<Done>,
) {
  return async (form: FormData): Promise<ActionResult> => {
    try {
      const user = await authorize(permission ?? undefined);
      const done = (await run(user, await parseForm(schema, form), form)) ?? {};
      revalidatePath("/", "layout");
      const { t } = await getI18n();
      return { ok: true, message: done.message && t(done.message, done.vars), redirect: done.redirect, data: done.data };
    } catch (e) {
      unstable_rethrow(e);
      return describeError(e);
    }
  };
}
