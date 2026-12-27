import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { todayIn } from "../src/lib/dates";
import { closeDb, db } from "../src/server/db";
import { loadDemo } from "../src/server/demo";
import { hashPassword } from "../src/server/password";
import { users } from "../src/server/schema";
import { readSettings } from "../src/server/settings";

/** Demo vehicles plus one demo account per role. Set DEMO_PASSWORD to choose the password, otherwise one is generated. */
async function main() {
  const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString("base64url");
  const passwordHash = await hashPassword(password);
  const accounts = [["Demo Admin", "admin"], ["Demo Manager", "manager"], ["Demo Driver", "employee"]] as const;
  await db.transaction(async (tx) => {
    for (const [name, role] of accounts) {
      await tx.insert(users).values({ name, role, email: `${role}@demo.local`, passwordHash, isDemo: true }).onConflictDoNothing();
    }
    const [driver] = await tx.select().from(users).where(eq(users.email, "employee@demo.local"));
    await loadDemo(tx, null, todayIn((await readSettings(tx)).timeZone), [driver]);
  });
  console.log(`Demo data loaded.\nSign in with admin@demo.local, manager@demo.local or employee@demo.local\nPassword: ${password}`);
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(closeDb);
