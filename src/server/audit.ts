import type { AuditAction, AuditEntity } from "../lib/constants";
import type { Tx } from "./db";
import { auditLogs } from "./schema";

type Actor = { id: string; name: string } | null;

export async function audit(
  tx: Tx, user: Actor, action: AuditAction, entity: AuditEntity,
  info: { id?: string; label: string; vehicleId?: string | null; changes?: Record<string, [unknown, unknown]> },
) {
  await tx.insert(auditLogs).values({
    userId: user?.id, userName: user?.name ?? "System", action, entity,
    entityId: info.id, label: info.label, vehicleId: info.vehicleId ?? null,
    changes: info.changes && Object.keys(info.changes).length ? info.changes : null,
  });
}

/** Only the fields that really changed, as [before, after]. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const out: Record<string, [unknown, unknown]> = {};
  for (const [k, v] of Object.entries(after)) {
    if (["updatedAt", "registrationKey"].includes(k)) continue;
    if ((before[k] ?? null) !== (v ?? null)) out[k] = [before[k] ?? null, v ?? null];
  }
  return out;
}
