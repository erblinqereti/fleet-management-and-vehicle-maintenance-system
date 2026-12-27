"use server";

import { count, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { action, describeError, parseForm, type ActionResult } from "@/server/action";
import { audit } from "@/server/audit";
import { createSession, destroySession, getUser, loginLimiter } from "@/server/auth";
import { db } from "@/server/db";
import { ActionError, FieldError } from "@/server/field-error";
import { dummyHash, hashPassword, verifyPassword } from "@/server/password";
import { sessions, users } from "@/server/schema";
import { getSettings, writeSettings } from "@/server/settings";
import { asLocale } from "@/lib/i18n";
import { changePasswordSchema, loginSchema, setupSchema } from "@/lib/schemas";
import { z } from "zod";

const ONE_YEAR = 365 * 86_400;

export async function login(form: FormData): Promise<ActionResult> {
  try {
    const { email, password, next } = await parseForm(loginSchema, form);
    const limiter = await loginLimiter(email);
    if (await limiter.blocked()) throw new ActionError("Too many failed attempts. Wait 15 minutes and try again.");
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
    if (!user || !valid || !user.active) {
      await limiter.fail();
      throw new ActionError("The email address or password is not correct.");
    }
    await limiter.clear();
    await createSession(user.id);
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await audit(db, user, "login", "session", { id: user.id, label: "" });
    // Only paths inside the app, never "//other-site".
    return { ok: true, redirect: next && /^\/(?![/\\])/.test(next) ? next : "/dashboard" };
  } catch (e) {
    return describeError(e);
  }
}

/** Creates the first admin. Works only while the user table is empty. */
export async function setup(form: FormData): Promise<ActionResult> {
  try {
    const input = await parseForm(setupSchema, form);
    const passwordHash = await hashPassword(input.password);
    const user = await db.transaction(async (tx) => {
      await tx.execute(sql`lock table users in exclusive mode`);
      const [{ n }] = await tx.select({ n: count() }).from(users);
      if (n) throw new ActionError("The system is already set up. Please sign in.");
      const [u] = await tx.insert(users).values({ name: input.name, email: input.email, passwordHash, role: "admin", locale: asLocale((await cookies()).get("fleet_locale")?.value) }).returning();
      await writeSettings(tx, { ...(await getSettings()), companyName: input.companyName });
      await audit(tx, u, "create", "user", { id: u.id, label: u.name });
      return u;
    });
    await createSession(user.id);
    return { ok: true, redirect: "/dashboard" };
  } catch (e) {
    return describeError(e);
  }
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function changePassword(form: FormData): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) throw new ActionError("Your session has ended. Please sign in again.");
    const input = await parseForm(changePasswordSchema, form);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    const limiter = await loginLimiter(user.email);
    if (await limiter.blocked()) throw new ActionError("Too many failed attempts. Wait 15 minutes and try again.");
    if (!(await verifyPassword(input.current, row.passwordHash))) {
      await limiter.fail();
      throw new FieldError("current", "This is not your current password");
    }
    await db.update(users).set({ passwordHash: await hashPassword(input.password), mustChangePassword: false }).where(eq(users.id, user.id));
    // Signs out every other device.
    await db.delete(sessions).where(eq(sessions.userId, user.id));
    await createSession(user.id);
    await audit(db, user, "password", "user", { id: user.id, label: user.name });
    return { ok: true, message: "Password changed", redirect: "/dashboard" };
  } catch (e) {
    return describeError(e);
  }
}

export async function setLocale(value: string) {
  const locale = asLocale(value);
  (await cookies()).set("fleet_locale", locale, { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
  const user = await getUser();
  if (user) await db.update(users).set({ locale }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
}

export async function setTheme(value: string) {
  (await cookies()).set("fleet_theme", value === "dark" ? "dark" : "light", { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export const saveProfile = action(z.object({ name: z.string().trim().min(1, "Required").max(80, "Too long"), emailReminders: z.preprocess((v) => v === "on", z.boolean()) }), null,
  async (user, input) => {
    await db.update(users).set(input).where(eq(users.id, user.id));
    return { message: "Saved" };
  });
