import { getTableColumns, getTableName, sql } from "drizzle-orm";
import { PgDate, PgTimestamp, type PgTable } from "drizzle-orm/pg-core";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { audit } from "./audit";
import { db } from "./db";
import { ActionError } from "./field-error";
import * as s from "./schema";
import { store } from "./storage";

/** Parents before children, so foreign keys hold while restoring. Sessions and login attempts are left out on purpose. */
const TABLES: Record<string, PgTable> = {
  settings: s.settings, departments: s.departments, users: s.users, files: s.files, providers: s.providers, vehicles: s.vehicles,
  vehicleStatusLog: s.vehicleStatusLog, maintenanceCategories: s.maintenanceCategories, serviceIntervals: s.serviceIntervals,
  problemReports: s.problemReports, maintenanceRecords: s.maintenanceRecords, mileageLogs: s.mileageLogs, expenses: s.expenses,
  documents: s.documents, auditLogs: s.auditLogs,
};
const FORMAT = 1;
type Dump = { format: number; schema: number; createdAt: string; tables: Record<string, Record<string, unknown>[]> };

async function schemaVersion() {
  const res = await db.execute<{ n: number }>(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
  return res.rows[0].n;
}

/** One zip with all records and all uploaded files. */
export async function createBackup(): Promise<{ data: Uint8Array; missing: string[] }> {
  const dump: Dump = { format: FORMAT, schema: await schemaVersion(), createdAt: new Date().toISOString(), tables: {} };
  await db.transaction(async (tx) => {
    for (const [name, table] of Object.entries(TABLES)) dump.tables[name] = await tx.select().from(table);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  const zip: Zippable = { "data.json": strToU8(JSON.stringify(dump)) };
  const missing: string[] = [];
  for (const f of dump.tables.files as { storageKey: string; originalName: string }[]) {
    try { zip[`files/${f.storageKey}`] = [await store.get(f.storageKey), { level: 0 }]; } catch { missing.push(f.originalName); }
  }
  return { data: zipSync(zip, { level: 6 }), missing };
}

/** Replaces everything. Runs in one transaction: if any row fails, the current data stays as it was. */
export async function restoreBackup(zip: Uint8Array, user: { id: string; name: string }) {
  let dump: Dump, entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip);
    dump = JSON.parse(strFromU8(entries["data.json"]));
  } catch {
    throw new ActionError("This is not a backup file of this system.");
  }
  if (dump.format !== FORMAT || !dump.tables?.users) throw new ActionError("This is not a backup file of this system.");
  if (dump.schema !== (await schemaVersion())) throw new ActionError("This backup comes from another version of the system. Restore it with the same version, then update.");
  if (!dump.tables.users.some((u) => u.role === "admin" && u.active)) throw new ActionError("This backup has no active admin, so nobody could sign in after restoring it.");

  // Files get written first. An unused leftover is harmless; a record without its file is not.
  for (const f of dump.tables.files as { storageKey: string }[]) {
    const data = entries[`files/${f.storageKey}`];
    if (!data) continue;
    await store.remove(f.storageKey);
    await store.put(f.storageKey, Buffer.from(data));
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`truncate ${sql.join([...Object.values(TABLES), s.sessions, s.loginAttempts].map((t) => sql`${t}`), sql`, `)} restart identity`);
    for (const [name, table] of Object.entries(TABLES)) {
      const columns = getTableColumns(table);
      const rows = (dump.tables[name] ?? []).map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k in columns).map(([k, v]) =>
        [k, v && columns[k] instanceof PgTimestamp && !(columns[k] instanceof PgDate) ? new Date(v as string) : v])));
      for (let i = 0; i < rows.length; i += 500) await tx.insert(table).values(rows.slice(i, i + 500));
    }
    for (const t of [s.problemReports, s.maintenanceRecords]) {
      const name = getTableName(t);
      await tx.execute(sql`select setval(pg_get_serial_sequence(${name}, 'number'), greatest((select max(number) from ${t}), 1), exists(select 1 from ${t}))`);
    }
    const known = (dump.tables.users as { id: string }[]).some((u) => u.id === user.id);
    await audit(tx, known ? user : { ...user, id: null as unknown as string }, "restore_backup", "database", { label: dump.createdAt.slice(0, 16).replace("T", " ") });
  });
  return Object.fromEntries(Object.entries(dump.tables).map(([k, v]) => [k, v.length]));
}
