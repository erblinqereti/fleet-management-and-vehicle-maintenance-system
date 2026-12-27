"use server";

import { and, count, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { action, filesFrom } from "@/server/action";
import { audit, diff } from "@/server/audit";
import { restoreBackup } from "@/server/backup";
import { db, type Tx } from "@/server/db";
import { loadDemo, removeDemo } from "@/server/demo";
import { emailConfigured, sendReminderEmails } from "@/server/email";
import { ActionError, FieldError } from "@/server/field-error";
import { commitImport, readImport } from "@/server/import";
import { hashPassword } from "@/server/password";
import { departments, maintenanceCategories, maintenanceRecords, serviceIntervals, sessions, users } from "@/server/schema";
import { getSettings, getToday, settingsSchema, writeSettings } from "@/server/settings";
import { categorySchema, idSchema, textSchema, userSchema } from "@/lib/schemas";

// ── Users ───────────────────────────────────────────────────────────────────
async function keepOneAdmin(tx: Tx, exceptId: string) {
  // Locked, so two admins can not demote each other at the same moment.
  const others = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.active, true))).for("update");
  if (!others.some((o) => o.id !== exceptId)) throw new ActionError("At least one active admin is required.");
}

export const saveUser = action(userSchema, "users.manage", async (actor, { id, password, ...input }) => {
  if (!id && !password) throw new FieldError("password", "Required");
  const passwordHash = password ? await hashPassword(password) : undefined;
  await db.transaction(async (tx) => {
    if (!id) {
      const [u] = await tx.insert(users).values({ ...input, passwordHash: passwordHash!, mustChangePassword: true }).returning();
      return audit(tx, actor, "create", "user", { id: u.id, label: u.name });
    }
    const [before] = await tx.select().from(users).where(eq(users.id, id));
    if (!before) throw new ActionError("This record no longer exists.");
    if (before.role === "admin" && (input.role !== "admin" || !input.active)) await keepOneAdmin(tx, id);
    await tx.update(users).set({ ...input, ...(passwordHash ? { passwordHash, mustChangePassword: id !== actor.id } : {}) }).where(eq(users.id, id));
    if (!input.active || (passwordHash && id !== actor.id)) await tx.delete(sessions).where(eq(sessions.userId, id));
    await audit(tx, actor, passwordHash ? "password" : "update", "user", { id, label: input.name, changes: diff(before, input) });
  });
  return { message: "User saved" };
});

export const deleteUser = action(idSchema, "users.manage", async (actor, { id }) => {
  if (id === actor.id) throw new ActionError("You can not delete your own account.");
  await db.transaction(async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, id));
    if (!u) throw new ActionError("This record no longer exists.");
    if (u.role === "admin") await keepOneAdmin(tx, id);
    await tx.delete(users).where(eq(users.id, id));
    await audit(tx, actor, "delete", "user", { id, label: u.name });
  });
  return { message: "User deleted" };
});

// ── Settings ────────────────────────────────────────────────────────────────
export const saveSettings = action(settingsSchema, "settings.manage", async (user, input) => {
  const before = await getSettings();
  await db.transaction(async (tx) => {
    await writeSettings(tx, input);
    await audit(tx, user, "update", "settings", { label: "", changes: diff(before, input) });
  });
  return { message: "Settings saved" };
});

export const saveCategory = action(categorySchema, "settings.manage", async (user, { id, intervalKm, intervalMonths, ...input }) => {
  await db.transaction(async (tx) => {
    const [c] = id
      ? await tx.update(maintenanceCategories).set(input).where(eq(maintenanceCategories.id, id)).returning()
      : await tx.insert(maintenanceCategories).values(input).returning();
    if (!c) throw new ActionError("This record no longer exists.");
    await tx.delete(serviceIntervals).where(and(eq(serviceIntervals.categoryId, c.id), isNull(serviceIntervals.vehicleId)));
    if (intervalKm || intervalMonths) await tx.insert(serviceIntervals).values({ categoryId: c.id, intervalKm, intervalMonths });
    await audit(tx, user, id ? "update" : "create", "category", { id: c.id, label: c.name, changes: { interval: [null, `${intervalKm ?? "–"} km / ${intervalMonths ?? "–"} months`] } });
  });
  return { message: "Category saved" };
});

export const deleteCategory = action(idSchema, "settings.manage", async (user, { id }) => {
  const [{ n }] = await db.select({ n: count() }).from(maintenanceRecords).where(eq(maintenanceRecords.categoryId, id));
  if (n) throw new ActionError("This category is used by maintenance records. Turn it off instead.");
  const [c] = await db.delete(maintenanceCategories).where(eq(maintenanceCategories.id, id)).returning();
  if (c) await audit(db, user, "delete", "category", { id, label: c.name });
  return { message: "Category deleted" };
});

export const saveDepartment = action(z.object({ id: z.preprocess((v) => v || undefined, z.uuid().optional()), name: textSchema(60) }), "settings.manage", async (user, { id, name }) => {
  if (id) await db.update(departments).set({ name }).where(and(eq(departments.id, id), ne(departments.name, name)));
  else await db.insert(departments).values({ name });
  await audit(db, user, id ? "update" : "create", "department", { id, label: name });
  return { message: "Department saved" };
});

export const deleteDepartment = action(idSchema, "settings.manage", async (user, { id }) => {
  const [d] = await db.delete(departments).where(eq(departments.id, id)).returning();
  if (d) await audit(db, user, "delete", "department", { id, label: d.name });
  return { message: "Department deleted" };
});

export const sendRemindersNow = action(z.object({}), "settings.manage", async () => {
  if (!emailConfigured()) throw new ActionError("Email is not set up on the server.");
  const { sent, due } = await sendReminderEmails().catch((e) => {
    console.error(e);
    throw new ActionError("The mail server did not accept the message. Check the SMTP settings.");
  });
  if (!due) return { message: "Nothing is due, so no email was sent" };
  if (!sent) throw new ActionError("Nobody has turned on reminder emails yet. Users do that in their account.");
  return { message: "Reminder email sent to {n} people", vars: { n: sent } };
});

// ── Data ────────────────────────────────────────────────────────────────────
export const restoreDatabase = action(z.object({ confirm: z.string() }), "database.manage", async (user, { confirm }, form) => {
  const [file] = filesFrom(form, "file");
  if (!file) throw new FieldError("file", "Choose a file");
  if (confirm.trim().toUpperCase() !== "RESTORE") throw new FieldError("confirm", "Type RESTORE to continue");
  const zip = new Uint8Array(await file.arrayBuffer());
  await restoreBackup(zip, user);
  return { message: "Backup restored. Please sign in again.", redirect: "/login" };
});

export const loadDemoData = action(z.object({}), "database.manage", async (user) => {
  const today = await getToday();
  await db.transaction((tx) => loadDemo(tx, user, today));
  return { message: "Demo data loaded" };
});
export const removeDemoData = action(z.object({}), "database.manage", async (user) => {
  await removeDemo(user);
  return { message: "Demo data removed" };
});

export const importVehicles = action(z.object({ commit: z.string().optional() }), "vehicles.manage", async (user, { commit }, form) => {
  const [file] = filesFrom(form, "file");
  if (!file) throw new FieldError("file", "Choose a file");
  const today = await getToday();
  const rows = await readImport(db, Buffer.from(await file.arrayBuffer()), today);
  if (!commit) return { data: rows.map((r) => ({ line: r.line, registration: r.registration, vehicle: r.vehicle, errors: r.errors })) };
  const n = await db.transaction((tx) => commitImport(tx, user, rows, today));
  return { message: "{n} vehicles imported", vars: { n }, redirect: "/vehicles" };
});
