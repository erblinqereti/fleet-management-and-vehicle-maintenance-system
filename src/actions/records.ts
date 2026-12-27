"use server";

import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { action, filesFrom } from "@/server/action";
import { audit, diff } from "@/server/audit";
import { authorizeVehicle } from "@/server/auth";
import { db } from "@/server/db";
import { ActionError, FieldError } from "@/server/field-error";
import { documents, expenses, problemReports, providers, vehicles } from "@/server/schema";
import { getToday } from "@/server/settings";
import { prepareUpload, removeUnusedFiles, saveFile, type PreparedFile } from "@/server/storage";
import { addReading, readingConflict } from "@/server/services/mileage";
import { documentEditSchema, documentSchema, expenseSchema, idSchema, problemSchema, providerSchema } from "@/lib/schemas";
import { LABELS, PRIORITIES } from "@/lib/constants";
import { problemNo } from "@/lib/utils";

const GONE = "This record no longer exists.";

// ── Expenses ────────────────────────────────────────────────────────────────
export const saveExpense = action(expenseSchema, "expenses.manage", async (user, { id, ...input }) => {
  const label = `${LABELS.expense[input.category]} · ${input.amount.toFixed(2)}`;
  await db.transaction(async (tx) => {
    if (id) {
      const [before] = await tx.select().from(expenses).where(eq(expenses.id, id));
      if (!before) throw new ActionError(GONE);
      await tx.update(expenses).set(input).where(eq(expenses.id, id));
      await audit(tx, user, "update", "expense", { id, vehicleId: input.vehicleId, label, changes: diff(before, input) });
    } else {
      const [e] = await tx.insert(expenses).values({ ...input, createdBy: user.id }).returning();
      await audit(tx, user, "create", "expense", { id: e.id, vehicleId: e.vehicleId, label });
    }
  });
  return { message: "Expense saved" };
});

export const deleteExpense = action(idSchema, "expenses.manage", async (user, { id }) => {
  const [e] = await db.delete(expenses).where(eq(expenses.id, id)).returning();
  if (!e) throw new ActionError(GONE);
  await audit(db, user, "delete", "expense", { id, vehicleId: e.vehicleId, label: `${LABELS.expense[e.category]} · ${e.amount.toFixed(2)}` });
  return { message: "Expense deleted" };
});

// ── Documents ───────────────────────────────────────────────────────────────
const EXPIRY_FIELD = { insurance: "insuranceExpiry", registration: "registrationExpiry", inspection: "inspectionExpiry" } as const;

export const uploadDocument = action(documentSchema, "documents.manage", async (user, input, form) => {
  const [file] = filesFrom(form, "file");
  if (!file) throw new FieldError("file", "Choose a file");
  const [v] = await db.select().from(vehicles).where(eq(vehicles.id, input.vehicleId));
  if (!v) throw new FieldError("vehicleId", "Vehicle not found.");
  const upload = await prepareUpload(file);
  const field = input.type in EXPIRY_FIELD ? EXPIRY_FIELD[input.type as keyof typeof EXPIRY_FIELD] : null;
  // A renewed policy or certificate moves the vehicle's own expiry date forward, never back.
  const renews = field && input.expiresAt && (!v[field] || input.expiresAt > v[field]!);
  await db.transaction(async (tx) => {
    const saved = await saveFile(tx, upload, user.id);
    const [d] = await tx.insert(documents).values({ ...input, title: input.title ?? upload.name.replace(/\.\w+$/, ""), fileId: saved.id }).returning();
    if (renews) await tx.update(vehicles).set({ [field]: input.expiresAt }).where(eq(vehicles.id, v.id));
    await audit(tx, user, "upload", "document", {
      id: d.id, vehicleId: v.id, label: `${d.title} · ${v.registration}`, changes: renews ? { [field]: [v[field], input.expiresAt] } : undefined,
    });
  });
  return { message: renews ? "Document uploaded and expiry date updated" : "Document uploaded" };
});

export const editDocument = action(documentEditSchema, "documents.manage", async (user, { id, ...input }) => {
  const [before] = await db.select().from(documents).where(eq(documents.id, id));
  if (!before) throw new ActionError(GONE);
  await db.update(documents).set(input).where(eq(documents.id, id));
  await audit(db, user, "update", "document", { id, vehicleId: before.vehicleId, label: input.title, changes: diff(before, input) });
  return { message: "Changes saved" };
});

export const deleteDocument = action(idSchema, "documents.manage", async (user, { id }) => {
  const [d] = await db.delete(documents).where(eq(documents.id, id)).returning();
  if (!d) throw new ActionError(GONE);
  await removeUnusedFiles([d.fileId]);
  await audit(db, user, "delete", "document", { id, vehicleId: d.vehicleId, label: d.title });
  return { message: "Document deleted" };
});

// ── Problem reports ─────────────────────────────────────────────────────────
const MAX_PHOTOS = 5;

export const reportProblem = action(problemSchema, null, async (user, { qrToken, ...input }, form) => {
  const v = await authorizeVehicle(user, input.vehicleId, qrToken);
  const photos = filesFrom(form, "photos");
  if (photos.length > MAX_PHOTOS) throw new FieldError("photos", "Add at most 5 photos");
  const uploads: PreparedFile[] = [];
  for (const p of photos) uploads.push(await prepareUpload(p, { imageOnly: true }));
  const today = await getToday();
  const report = await db.transaction(async (tx) => {
    await tx.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, v.id)).for("update");
    if (input.mileage !== null) {
      const c = await readingConflict(tx, v.id, today, input.mileage, { sameDay: true });
      if (c) throw new FieldError("mileage", "Lower than an earlier odometer reading of this vehicle");
      if (input.mileage > v.currentMileage || v.mileageDate !== today) {
        await addReading(tx, { vehicleId: v.id, reading: input.mileage, readingDate: today, source: "problem", userId: user.id });
      }
    }
    const [r] = await tx.insert(problemReports).values({ ...input, reportedBy: user.id }).returning();
    for (const u of uploads) {
      const f = await saveFile(tx, u, user.id);
      await tx.insert(documents).values({ vehicleId: v.id, problemReportId: r.id, fileId: f.id, type: "photo", title: `${problemNo(r.number)} ${u.name}` });
    }
    await audit(tx, user, "create", "problem", { id: r.id, vehicleId: v.id, label: `${problemNo(r.number)} · ${v.registration}` });
    return r;
  });
  return { message: "Problem reported. Thank you.", redirect: `/problems/${report.id}` };
});

export const reviewProblem = action(
  idSchema.extend({ status: z.enum(["open", "in_review", "resolved", "dismissed"]), priority: z.enum(PRIORITIES), resolutionNote: z.string().trim().max(1000, "Too long").optional() }),
  "problems.review",
  async (user, { id, ...input }) => {
    const [before] = await db.select().from(problemReports).where(eq(problemReports.id, id));
    if (!before) throw new ActionError(GONE);
    if (input.status === "dismissed" && !input.resolutionNote) throw new FieldError("resolutionNote", "Tell the reporter why it is dismissed");
    const change = { ...input, resolutionNote: input.resolutionNote || null, reviewedBy: user.id };
    await db.update(problemReports).set(change).where(eq(problemReports.id, id));
    await audit(db, user, "status", "problem", { id, vehicleId: before.vehicleId, label: problemNo(before.number), changes: diff(before, input) });
    return { message: "Report updated" };
  });

// ── Service providers ───────────────────────────────────────────────────────
export const saveProvider = action(providerSchema, "providers.manage", async (user, { id, ...input }) => {
  const [same] = await db.select().from(providers).where(sql`lower(${providers.name}) = lower(${input.name})`);
  if (same && same.id !== id) throw new FieldError("name", "This name is already in use");
  if (id) {
    const [before] = await db.select().from(providers).where(eq(providers.id, id));
    if (!before) throw new ActionError(GONE);
    await db.update(providers).set(input).where(eq(providers.id, id));
    await audit(db, user, "update", "provider", { id, label: input.name, changes: diff(before, input) });
    return { message: "Changes saved" };
  }
  const [p] = await db.insert(providers).values(input).returning();
  await audit(db, user, "create", "provider", { id: p.id, label: p.name });
  return { message: "Service provider added", data: { id: p.id, name: p.name } };
});

export const archiveProvider = action(idSchema, "providers.manage", async (user, { id }) => {
  const [p] = await db.update(providers).set({ archived: sql`not ${providers.archived}` }).where(eq(providers.id, id)).returning();
  if (!p) throw new ActionError(GONE);
  await audit(db, user, p.archived ? "archive" : "restore", "provider", { id, label: p.name });
  return { message: p.archived ? "Service provider archived" : "Service provider restored" };
});
