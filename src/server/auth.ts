import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, lt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { asLocale, createT, type Locale } from "../lib/i18n";
import { can, type Permission } from "../lib/permissions";
import type { Role } from "../lib/constants";
import { createFormatter } from "../lib/format";
import { db } from "./db";
import { ActionError } from "./field-error";
import { loginAttempts, sessions, users, vehicles } from "./schema";
import { getSettings } from "./settings";

const COOKIE = "fleet_session";
const SESSION_DAYS = 14;
const MAX_ATTEMPTS = 8;
const WINDOW_MINUTES = 15;

export type CurrentUser = { id: string; name: string; email: string; role: Role; locale: Locale; mustChangePassword: boolean };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", expires: expiresAt,
    // Follows APP_URL, so a plain-http office network still works while https sites get a Secure cookie.
    secure: process.env.APP_URL?.startsWith("https://") ?? false,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  jar.delete(COOKIE);
}

/** Deduplicated per request. The role is read from the database every time, so changes apply at once. */
export const getUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, locale: users.locale, mustChangePassword: users.mustChangePassword })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
  return row ? { ...row, locale: asLocale(row.locale) } : null;
});

/** For pages. Sends visitors to the login page, and answers 404 when the role is not allowed. */
export async function requireUser(permission?: Permission, returnTo?: string): Promise<CurrentUser> {
  const user = await getUser();
  if (!user) redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (permission && !can(user, permission)) notFound();
  return user;
}

/** For server actions and API routes: throws instead of redirecting. */
export async function authorize(permission?: Permission): Promise<CurrentUser> {
  const user = await getUser();
  if (!user) throw new ActionError("Your session has ended. Please sign in again.");
  if (user.mustChangePassword) throw new ActionError("Change your password first.");
  if (permission && !can(user, permission)) throw new ActionError("You do not have permission to do this.");
  return user;
}

/** Row filter: employees only ever see vehicles assigned to them. */
export const vehicleScope = (user: CurrentUser) =>
  can(user, "vehicles.viewAll") ? undefined : and(eq(vehicles.driverId, user.id), isNull(vehicles.archivedAt));

/**
 * Employees may submit mileage and problems for an assigned vehicle, or for one whose QR code they scanned
 * (pool cars). The QR token is random, so it can not be guessed from a vehicle link.
 */
export async function authorizeVehicle(user: CurrentUser, vehicleId: string, qrToken?: string) {
  const [v] = await db.select().from(vehicles).where(eq(vehicles.id, vehicleId));
  const allowed = v && (can(user, "vehicles.viewAll") || (!v.archivedAt && (v.driverId === user.id || v.qrToken === qrToken)));
  if (!allowed) throw new ActionError("Vehicle not found.");
  return v;
}

export async function clientIp() {
  const hops = Number(process.env.TRUST_PROXY ?? 0);
  if (!hops) return null;
  const chain = (await headers()).get("x-forwarded-for")?.split(",").map((s) => s.trim()) ?? [];
  return chain.at(-hops) ?? null;
}

/** Counts failures per account and, behind a trusted proxy, per address. */
export async function loginLimiter(email: string) {
  const ip = await clientIp();
  const keys = [`email:${email}`, ...(ip ? [`ip:${ip}`] : [])];
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000);
  return {
    async blocked() {
      for (const key of keys) {
        const [{ n }] = await db.select({ n: count() }).from(loginAttempts).where(and(eq(loginAttempts.key, key), gt(loginAttempts.createdAt, since)));
        if (n >= (key.startsWith("ip:") ? MAX_ATTEMPTS * 5 : MAX_ATTEMPTS)) return true;
      }
      return false;
    },
    async fail() {
      await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, since));
      await db.insert(loginAttempts).values(keys.map((key) => ({ key })));
    },
    clear: () => db.delete(loginAttempts).where(eq(loginAttempts.key, `email:${email}`)),
  };
}

/** Language, translator and number formats for the current request. */
export const getI18n = cache(async () => {
  const user = await getUser();
  const locale = user?.locale ?? asLocale((await cookies()).get("fleet_locale")?.value);
  const s = await getSettings();
  return { locale, t: createT(locale), f: createFormatter(locale, s.currency, s.timeZone), currency: s.currency, timeZone: s.timeZone };
});
