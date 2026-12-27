"use server";

import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { action, filesFrom } from "@/server/action";
import { audit } from "@/server/audit";
import { authorize, authorizeVehicle } from "@/server/auth";
import { db } from "@/server/db";
import { ActionError, FieldError } from "@/server/field-error";
import { mileageLogs, serviceIntervals, vehicles } from "@/server/schema";
import { getToday } from "@/server/settings";
import { prepareUpload, removeUnusedFiles, saveFile } from "@/server/storage";
import { addReading, readingConflict, refreshMileage } from "@/server/services/mileage";
import { createVehicle, setVehicleStatus, updateVehicle, vehicleLabel } from "@/server/services/vehicles";
import { VEHICLE_STATUSES } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { idSchema, intervalFields, mileageSchema, newVehicleSchema, vehicleSchema } from "@/lib/schemas";
import { registrationKey } from "@/lib/utils";

async function requireVehicle(id: string) {
  const [v] = await db.select().from(vehicles).where(eq(vehicles.id, id));
  if (!v) throw new ActionError("Vehicle not found.");
  return v;
}

export const addVehicle = action(newVehicleSchema, "vehicles.manage", async (user, input, form) => {
  const today = await getToday();
  if (input.mileageDate && input.mileageDate > today) throw new FieldError("mileageDate", "The date can not be in the future");
  const [photo] = filesFrom(form, "image");
  const image = photo && (await prepareUpload(photo, { imageOnly: true }));
  const v = await db.transaction(async (tx) => {
    const imageFileId = image ? (await saveFile(tx, image, user.id)).id : null;
    return createVehicle(tx, user, { ...input, mileageDate: input.mileageDate ?? today, imageFileId });
  });
  return { message: "Vehicle added", redirect: `/vehicles/${v.id}` };
});

export const editVehicle = action(vehicleSchema.extend({ id: z.uuid(), removeImage: z.preprocess((v) => v === "on", z.boolean()) }), "vehicles.manage", async (user, { id, removeImage, ...input }, form) => {
  const before = await requireVehicle(id);
  const [photo] = filesFrom(form, "image");
  const image = photo && (await prepareUpload(photo, { imageOnly: true }));
  await db.transaction(async (tx) => {
    const imageFileId = image ? (await saveFile(tx, image, user.id)).id : removeImage ? null : before.imageFileId;
    await updateVehicle(tx, user, before, { ...input, imageFileId });
  });
  await removeUnusedFiles([before.imageFileId]);
  return { message: "Changes saved", redirect: `/vehicles/${id}` };
});

export const archiveVehicle = action(idSchema.extend({ restore: z.string().optional() }), "vehicles.manage", async (user, { id, restore }) => {
  const v = await requireVehicle(id);
  await db.update(vehicles).set({ archivedAt: restore ? null : new Date() }).where(eq(vehicles.id, id));
  await audit(db, user, restore ? "restore" : "archive", "vehicle", { id, vehicleId: id, label: vehicleLabel(v) });
  return { message: restore ? "Vehicle restored" : "Vehicle archived" };
});

export const changeVehicleStatus = action(idSchema.extend({ status: z.enum(VEHICLE_STATUSES) }), "vehicles.manage", async (user, { id, status }) => {
  const v = await requireVehicle(id);
  if (v.status === status) return;
  await db.transaction(async (tx) => {
    await setVehicleStatus(tx, id, status);
    await audit(tx, user, "status", "vehicle", { id, vehicleId: id, label: vehicleLabel(v), changes: { status: [v.status, status] } });
  });
  return { message: "Status updated" };
});

const BIG_JUMP_KM = 10_000;

export const submitMileage = action(mileageSchema, null, async (user, input) => {
  const v = await authorizeVehicle(user, input.vehicleId, input.qrToken);
  if (input.readingDate > (await getToday())) throw new FieldError("readingDate", "The date can not be in the future");
  const correction = input.correction && can(user, "vehicles.manage");
  await db.transaction(async (tx) => {
    await tx.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, v.id)).for("update");
    if (!correction) {
      const c = await readingConflict(tx, v.id, input.readingDate, input.reading, { sameDay: true });
      if (c) throw new FieldError("reading", c.kind === "low" ? "Lower than an earlier odometer reading of this vehicle" : "Higher than a later odometer reading of this vehicle");
      if (input.reading - v.currentMileage > BIG_JUMP_KM && !input.confirmed) {
        throw new FieldError("confirmed", "This is more than 10,000 km above the last reading. Check the number, then confirm it.");
      }
    }
    await addReading(tx, {
      vehicleId: v.id, reading: input.reading, readingDate: input.readingDate, note: input.note, isCorrection: correction,
      source: input.qrToken ? "qr" : "manual", userId: user.id,
    });
    await audit(tx, user, "mileage", "vehicle", { id: v.id, vehicleId: v.id, label: vehicleLabel(v), changes: { currentMileage: [v.currentMileage, input.reading] } });
  });
  return { message: "Mileage updated" };
});

export const deleteMileage = action(idSchema, "vehicles.manage", async (user, { id }) => {
  await db.transaction(async (tx) => {
    const [log] = await tx.select().from(mileageLogs).where(eq(mileageLogs.id, id));
    if (!log) throw new ActionError("This record no longer exists.");
    if (log.maintenanceId) throw new ActionError("This reading belongs to a maintenance record. Edit that record instead.");
    const others = await tx.select({ id: mileageLogs.id }).from(mileageLogs).where(and(eq(mileageLogs.vehicleId, log.vehicleId), ne(mileageLogs.id, id))).limit(1);
    if (!others.length) throw new ActionError("A vehicle needs at least one odometer reading.");
    await tx.delete(mileageLogs).where(eq(mileageLogs.id, id));
    await refreshMileage(tx, log.vehicleId);
    await audit(tx, user, "delete", "mileage", { id, vehicleId: log.vehicleId, label: `${log.reading} km · ${log.readingDate}` });
  });
  return { message: "Reading deleted" };
});

/** Per-vehicle override of a service interval. mode "default" removes the override. */
export const saveVehicleInterval = action(
  z.object({ vehicleId: z.uuid(), categoryId: z.uuid(), mode: z.enum(["default", "custom", "off"]), ...intervalFields }), "vehicles.manage",
  async (user, { vehicleId, categoryId, mode, intervalKm, intervalMonths }) => {
    const v = await requireVehicle(vehicleId);
    if (mode === "custom" && !intervalKm && !intervalMonths) throw new FieldError("intervalKm", "Enter a distance, a time, or both");
    await db.transaction(async (tx) => {
      await tx.delete(serviceIntervals).where(and(eq(serviceIntervals.vehicleId, vehicleId), eq(serviceIntervals.categoryId, categoryId)));
      if (mode !== "default") {
        await tx.insert(serviceIntervals).values({ vehicleId, categoryId, enabled: mode === "custom", ...(mode === "custom" ? { intervalKm, intervalMonths } : {}) });
      }
      await audit(tx, user, "update", "interval", { vehicleId, label: vehicleLabel(v), changes: { interval: [null, mode === "custom" ? `${intervalKm ?? "–"} km / ${intervalMonths ?? "–"} months` : mode] } });
    });
    return { message: "Interval saved" };
  });

/** Live duplicate check while typing. The unique index in the database is the real guard. */
export async function findDuplicate(registration: string, ownId?: string) {
  await authorize("vehicles.manage");
  const key = registrationKey(String(registration));
  if (key.length < 2) return null;
  const [v] = await db.select({ id: vehicles.id, registration: vehicles.registration, manufacturer: vehicles.manufacturer, model: vehicles.model, archivedAt: vehicles.archivedAt })
    .from(vehicles).where(eq(vehicles.registrationKey, key));
  return v && v.id !== ownId ? { id: v.id, label: vehicleLabel(v), archived: !!v.archivedAt } : null;
}
