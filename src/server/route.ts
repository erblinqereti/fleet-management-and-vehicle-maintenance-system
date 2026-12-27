import "server-only";
import type { Permission } from "../lib/permissions";
import { authorize, type CurrentUser } from "./auth";
import { ActionError } from "./field-error";

/** Wraps an API route: JSON errors, sign-in and permission check. Read-only routes only; changes go through server actions. */
export async function guarded(permission: Permission | null, run: (user: CurrentUser) => Promise<Response>) {
  let user: CurrentUser;
  try {
    user = await authorize(permission ?? undefined);
  } catch (e) {
    if (e instanceof ActionError) return Response.json({ error: e.message }, { status: e.message.startsWith("Your session") ? 401 : 403 });
    throw e;
  }
  return run(user);
}
export const notFoundResponse = () => Response.json({ error: "Not found" }, { status: 404 });
export function download(data: Uint8Array, name: string, type: string) {
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
