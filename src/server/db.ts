import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, types } from "pg";
import * as schema from "./schema";

types.setTypeParser(20, Number); // count() returns bigint; fleet-sized numbers fit a JS number

export type Db = NodePgDatabase<typeof schema>;
/** Either the pool or an open transaction. */
export type Tx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { fleetPool?: Pool };

function pool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  return (globalForDb.fleetPool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DATABASE_POOL ?? 10) }));
}

let instance: Db | undefined;
/** Connects on first use, so `next build` does not need a database. */
export const db = new Proxy({} as Db, {
  get(_, key) {
    instance ??= drizzle(pool(), { schema });
    const value = Reflect.get(instance, key);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
export const closeDb = () => globalForDb.fleetPool?.end();
