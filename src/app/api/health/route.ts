import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/server/db";

/** For uptime checks and the Docker health check. */
export async function GET() {
  await connection();
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "database unavailable" }, { status: 503 });
  }
}
