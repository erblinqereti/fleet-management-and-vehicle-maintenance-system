import { cache } from "react";
import { z } from "zod";
import { todayIn } from "../lib/dates";
import { db, type Tx } from "./db";
import { settings } from "./schema";

const days = (max: number) => z.coerce.number().int().min(0).max(max);

export const settingsSchema = z.object({
  companyName: z.string().trim().min(1).max(80).default("Fleet Management"),
  currency: z.enum(["EUR", "USD", "GBP", "CHF", "ALL"]).default("EUR"),
  timeZone: z.string().refine((tz) => {
    try { return !!new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { return false; }
  }).default("Europe/Tirane"),
  warnKm: days(100_000).default(500),
  warnDays: days(365).default(30),
  upcomingKm: days(100_000).default(2000),
  upcomingDays: days(730).default(60),
  mileageStaleDays: z.coerce.number().int().min(1).max(365).default(30),
}).refine((s) => s.upcomingKm >= s.warnKm, { path: ["upcomingKm"], message: "Must be at least as large as the “due soon” value" })
  .refine((s) => s.upcomingDays >= s.warnDays, { path: ["upcomingDays"], message: "Must be at least as large as the “due soon” value" });

export type Settings = z.infer<typeof settingsSchema>;

export async function readSettings(tx: Tx = db): Promise<Settings> {
  const rows = await tx.select().from(settings);
  return settingsSchema.parse(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}
export const getSettings = cache(() => readSettings());

export async function writeSettings(tx: Tx, values: Settings) {
  for (const [key, value] of Object.entries(values)) {
    await tx.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  }
}
export const getToday = async () => todayIn((await getSettings()).timeZone);
