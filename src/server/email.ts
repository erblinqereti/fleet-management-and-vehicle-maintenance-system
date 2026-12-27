import { and, eq, inArray } from "drizzle-orm";
import nodemailer from "nodemailer";
import { createFormatter } from "../lib/format";
import { asLocale, createT } from "../lib/i18n";
import { LABELS } from "../lib/constants";
import { db } from "./db";
import { loadFleetState } from "./queries/fleet";
import { users } from "./schema";
import { readSettings } from "./settings";

export const emailConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_FROM);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** One summary to every admin and manager who turned reminder emails on. Sends nothing when nothing is due. */
export async function sendReminderEmails(): Promise<{ sent: number; due: number }> {
  if (!emailConfigured()) throw new Error("Email is not set up. Fill in SMTP_HOST and SMTP_FROM.");
  const s = await readSettings();
  const state = await loadFleetState();
  const due = state.reminders.filter((r) => r.state === "overdue" || r.state === "due_soon");
  if (!due.length) return { sent: 0, due: 0 };
  const to = await db.select().from(users).where(and(eq(users.active, true), eq(users.emailReminders, true), inArray(users.role, ["admin", "manager"])));
  const port = Number(process.env.SMTP_PORT || 587);
  const mailer = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  for (const u of to) {
    const locale = asLocale(u.locale), t = createT(locale), f = createFormatter(locale, s.currency, s.timeZone);
    const overdue = due.filter((r) => r.state === "overdue").length;
    const lines = due.map((r) => [t(LABELS.reminder[r.state]), `${r.registration} ${r.vehicle}`, t(r.label), [r.dueDate && f.date(r.dueDate), r.dueMileage && f.km(r.dueMileage)].filter(Boolean).join(" / ")]);
    const url = `${process.env.APP_URL ?? ""}/reminders`;
    await mailer.sendMail({
      from: process.env.SMTP_FROM, to: u.email,
      subject: `${s.companyName}: ${t("{overdue} overdue, {soon} due soon", { overdue, soon: due.length - overdue })}`,
      text: [...lines.map((l) => l.join(" · ")), "", url].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1B2A41"><h2 style="color:#102A56">${esc(s.companyName)}</h2><table cellpadding="8" style="border-collapse:collapse;font-size:14px">${lines
        .map((l) => `<tr style="border-bottom:1px solid #DCE3EE">${l.map((c, i) => `<td${i === 0 ? ' style="font-weight:bold"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</table><p><a href="${esc(url)}" style="color:#155EEF">${esc(t("Open reminders"))}</a></p></div>`,
    });
  }
  return { sent: to.length, due: due.length };
}
