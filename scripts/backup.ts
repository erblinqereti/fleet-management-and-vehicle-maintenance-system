import "dotenv/config";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createBackup } from "../src/server/backup";
import { closeDb } from "../src/server/db";

/** Writes a full backup and keeps the newest BACKUP_KEEP files (default 30). Run it daily with cron. */
async function main() {
  const dir = path.resolve(process.env.BACKUP_DIR ?? "./data/backups");
  const keep = Math.max(1, Number(process.env.BACKUP_KEEP ?? 30));
  await mkdir(dir, { recursive: true });
  const { data, missing } = await createBackup();
  const file = path.join(dir, `fleet-backup-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.zip`);
  await writeFile(file, data, { mode: 0o600 });
  const old = (await readdir(dir)).filter((f) => /^fleet-backup-[\d-]+\.zip$/.test(f)).sort().slice(0, -keep);
  for (const f of old) await rm(path.join(dir, f));
  console.log(`Backup written: ${file}`);
  if (missing.length) { console.error(`Warning: ${missing.length} uploaded files are missing from the upload folder.`); process.exitCode = 2; }
}
main().catch((e) => { console.error("Backup failed:", e.message); process.exitCode = 1; }).finally(closeDb);
