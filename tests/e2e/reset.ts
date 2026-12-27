import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** Starts every run with an empty, migrated database. */
async function reset() {
  const url = process.env.E2E_DATABASE_URL ?? "";
  if (!new URL(url).pathname.endsWith("_test")) throw new Error("The name of the test database must end in _test.");
  const pool = new Pool({ connectionString: url });
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await pool.query("truncate audit_logs, sessions, login_attempts, documents, expenses, mileage_logs, maintenance_records, problem_reports, vehicle_status_log, vehicles, providers, files, users, departments, settings restart identity cascade");
  await pool.end();
}
reset().catch((e) => { console.error(e); process.exit(1); });
