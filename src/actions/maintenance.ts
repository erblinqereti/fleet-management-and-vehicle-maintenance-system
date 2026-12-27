"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { action, filesFrom } from "@/server/action";
import { db } from "@/server/db";
import { documents } from "@/server/schema";
import { getToday } from "@/server/settings";
import { prepareUpload, removeUnusedFiles, saveFile } from "@/server/storage";
import { deleteMaintenance, moveAppointment, saveMaintenance } from "@/server/services/maintenance";
import { idSchema, maintenanceSchema } from "@/lib/schemas";
import { isDay } from "@/lib/dates";
import { recordNo } from "@/lib/utils";

export const submitMaintenance = action(maintenanceSchema, "maintenance.manage", async (user, input, form) => {
  const uploads = await Promise.all(filesFrom(form, "file").map((f) => prepareUpload(f)));
  const today = await getToday();
  const r = await db.transaction(async (tx) => {
    const saved = await saveMaintenance(tx, user, input, today);
    for (const u of uploads) {
      const file = await saveFile(tx, u, user.id);
      await tx.insert(documents).values({
        vehicleId: saved.vehicleId, maintenanceId: saved.id, fileId: file.id, type: "invoice",
        title: saved.invoiceNumber ?? `${recordNo(saved.number)} ${u.name}`,
      });
    }
    // Attachments follow the record when it moves to another vehicle.
    if (input.id) await tx.update(documents).set({ vehicleId: saved.vehicleId }).where(eq(documents.maintenanceId, saved.id));
    return saved;
  });
  return { message: r.status === "completed" ? "Service saved" : "Appointment saved", redirect: `/maintenance/${r.id}` };
});

export const updateAppointment = action(
  idSchema.extend({ status: z.enum(["scheduled", "in_progress", "postponed", "cancelled"]), date: z.preprocess((v) => v || undefined, z.string().refine(isDay, "Enter a valid date").optional()) }),
  "maintenance.manage",
  async (user, { id, status, date }) => {
    await db.transaction((tx) => moveAppointment(tx, user, id, status, date));
    return { message: "Status updated" };
  });

export const removeMaintenance = action(idSchema, "maintenance.manage", async (user, { id }) => {
  const attached = await db.select({ fileId: documents.fileId }).from(documents).where(eq(documents.maintenanceId, id));
  const r = await db.transaction(async (tx) => {
    await tx.delete(documents).where(eq(documents.maintenanceId, id));
    return deleteMaintenance(tx, user, id);
  });
  await removeUnusedFiles(attached.map((a) => a.fileId));
  return { message: "Record deleted", redirect: `/vehicles/${r.vehicleId}?tab=maintenance` };
});
