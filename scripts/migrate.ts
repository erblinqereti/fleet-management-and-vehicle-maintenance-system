import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, db } from "../src/server/db";

migrate(db, { migrationsFolder: "./drizzle" })
  .then(() => console.log("Database is up to date."))
  .catch((e) => { console.error("Migration failed:", e.cause?.message ?? e.message); process.exitCode = 1; })
  .finally(closeDb);
