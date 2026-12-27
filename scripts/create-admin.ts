import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { closeDb, db } from "../src/server/db";
import { hashPassword } from "../src/server/password";
import { sessions, users } from "../src/server/schema";

/** Creates an admin, or resets the password of an existing account: npm run db:create-admin -- name@company.com "Full Name" */
async function main() {
  const [email, name = "Admin"] = process.argv.slice(2);
  if (!email?.includes("@")) throw new Error('Usage: npm run db:create-admin -- name@company.com "Full Name"');
  const password = randomBytes(12).toString("base64url");
  const values = { passwordHash: await hashPassword(password), role: "admin" as const, active: true, mustChangePassword: true };
  const [existing] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  if (existing) {
    await db.update(users).set(values).where(eq(users.id, existing.id));
    await db.delete(sessions).where(eq(sessions.userId, existing.id));
  } else await db.insert(users).values({ ...values, name, email: email.toLowerCase() });
  console.log(`${existing ? "Password reset for" : "Created admin"} ${email}\nTemporary password: ${password}`);
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(closeDb);
