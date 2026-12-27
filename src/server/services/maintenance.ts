import { and, eq } from "drizzle-orm";
import type { MaintenanceInput } from "../../lib/schemas";
import { recordNo } from "../../lib/utils";
import type { Day } from "../../lib/dates";
import { audit, diff } from "../audit";
import type { Tx } from "../db";
import { FieldError } from "../field-error";
import { maintenanceCategories, maintenanceRecords, mileageLogs, problemReports, vehicles } from "../schema";
import { addReading, readingConflict, refreshMileage } from "./mileage";
import { setVehicleStatus } from "./vehicles";

type Actor = { id: string; name: string } | null;
type Row = typeof maintenanceRecords.$inferSelect;

async function label(tx: Tx, r: Row) {
  const [x] = await tx.select({ reg: vehicles.registration, cat: maintenanceCategories.name }).from(vehicles)
    .innerJoin(maintenanceCategories, eq(maintenanceCategories.id, r.categoryId)).where(eq(vehicles.id, r.vehicleId));
  return `${recordNo(r.number)} · ${x.cat} · ${x.reg}`;
}

/** Work in progress takes the vehicle off the road; finishing the last job puts it back. */
async function syncVehicle(tx: Tx, vehicleId: string, wasRunning: boolean, isRunning: boolean) {
  if (wasRunning === isRunning) return;
  const [v] = await tx.select({ status: vehicles.status }).from(vehicles).where(eq(vehicles.id, vehicleId));
  const running = await tx.select({ id: maintenanceRecords.id }).from(maintenanceRecords)
    .where(and(eq(maintenanceRecords.vehicleId, vehicleId), eq(maintenanceRecords.status, "in_progress"))).limit(1);
  if (running.length && v.status !== "in_maintenance") await setVehicleStatus(tx, vehicleId, "in_maintenance");
  if (!running.length && v.status === "in_maintenance") await setVehicleStatus(tx, vehicleId, "operational");
}

async function syncProblem(tx: Tx, user: Actor, problemId: string | null, status: Row["status"] | "deleted") {
  if (!problemId) return;
  const next = status === "completed" ? "resolved" : status === "cancelled" || status === "deleted" ? "in_review" : "converted";
  await tx.update(problemReports).set({ status: next, reviewedBy: user?.id }).where(eq(problemReports.id, problemId));
}

async function syncMileage(tx: Tx, user: Actor, r: Row) {
  await tx.delete(mileageLogs).where(eq(mileageLogs.maintenanceId, r.id));
  await refreshMileage(tx, r.vehicleId);
  if (r.status !== "completed") return;
  const [v] = await tx.select().from(vehicles).where(eq(vehicles.id, r.vehicleId));
  // Someone may already have entered a higher reading later the same day; that one stays current.
  if (v.mileageDate === r.serviceDate && v.currentMileage >= r.mileage!) return;
  await addReading(tx, { vehicleId: r.vehicleId, reading: r.mileage!, readingDate: r.serviceDate!, source: "maintenance", maintenanceId: r.id, userId: user?.id ?? null });
}

export async function saveMaintenance(tx: Tx, user: Actor, { id, ...input }: MaintenanceInput, today: Day) {
  const completed = input.status === "completed";
  if (completed && input.serviceDate! > today) throw new FieldError("serviceDate", "A completed service can not be in the future");
  // Locks the vehicle, so two people saving at once can not mix up its mileage or status.
  const [vehicle] = await tx.select().from(vehicles).where(eq(vehicles.id, input.vehicleId)).for("update");
  if (!vehicle) throw new FieldError("vehicleId", "Vehicle not found.");
  if (completed) {
    const c = await readingConflict(tx, input.vehicleId, input.serviceDate!, input.mileage!, { sameDay: false, ignoreMaintenanceId: id });
    if (c) throw new FieldError("mileage", c.kind === "low" ? "Lower than an earlier odometer reading of this vehicle" : "Higher than a later odometer reading of this vehicle");
  }
  const data = { ...input, completedAt: completed ? new Date() : null };

  if (id) {
    const [before] = await tx.select().from(maintenanceRecords).where(eq(maintenanceRecords.id, id));
    if (!before) throw new FieldError("", "This record no longer exists.");
    if (completed && before.completedAt) data.completedAt = before.completedAt;
    const [r] = await tx.update(maintenanceRecords).set(data).where(eq(maintenanceRecords.id, id)).returning();
    await syncMileage(tx, user, r);
    if (before.vehicleId !== r.vehicleId) {
      await refreshMileage(tx, before.vehicleId);
      await syncVehicle(tx, before.vehicleId, before.status === "in_progress", false);
      await syncVehicle(tx, r.vehicleId, false, r.status === "in_progress");
    } else await syncVehicle(tx, r.vehicleId, before.status === "in_progress", r.status === "in_progress");
    if (before.status !== r.status) await syncProblem(tx, user, r.problemReportId, r.status);
    await audit(tx, user, completed && before.status !== "completed" ? "complete" : "update", "maintenance",
      { id: r.id, vehicleId: r.vehicleId, label: await label(tx, r), changes: diff(before, input) });
    return r;
  }
  const [r] = await tx.insert(maintenanceRecords).values({ ...data, createdBy: user?.id }).returning();
  await syncMileage(tx, user, r);
  await syncVehicle(tx, r.vehicleId, false, r.status === "in_progress");
  await syncProblem(tx, user, r.problemReportId, r.status);
  await audit(tx, user, completed ? "complete" : "create", "maintenance", { id: r.id, vehicleId: r.vehicleId, label: await label(tx, r) });
  return r;
}

/** Start, postpone or cancel an appointment. Completing needs the service details, so it goes through saveMaintenance. */
export async function moveAppointment(tx: Tx, user: Actor, id: string, status: "scheduled" | "in_progress" | "postponed" | "cancelled", newDate?: Day) {
  const [before] = await tx.select().from(maintenanceRecords).where(eq(maintenanceRecords.id, id)).for("update");
  if (!before) throw new FieldError("", "This record no longer exists.");
  if (before.status === "completed") throw new FieldError("", "This service is already completed.");
  if (status === "postponed" && !newDate) throw new FieldError("date", "Required");
  const change = { status, scheduledDate: newDate ?? before.scheduledDate };
  const [r] = await tx.update(maintenanceRecords).set(change).where(eq(maintenanceRecords.id, id)).returning();
  await syncVehicle(tx, r.vehicleId, before.status === "in_progress", status === "in_progress");
  await syncProblem(tx, user, r.problemReportId, status);
  await audit(tx, user, "status", "maintenance", { id, vehicleId: r.vehicleId, label: await label(tx, r), changes: diff(before, change) });
  return r;
}

export async function deleteMaintenance(tx: Tx, user: Actor, id: string) {
  const [r] = await tx.select().from(maintenanceRecords).where(eq(maintenanceRecords.id, id));
  if (!r) throw new FieldError("", "This record no longer exists.");
  const text = await label(tx, r);
  await tx.delete(maintenanceRecords).where(eq(maintenanceRecords.id, id)); // its odometer reading goes with it
  await refreshMileage(tx, r.vehicleId);
  await syncVehicle(tx, r.vehicleId, r.status === "in_progress", false);
  await syncProblem(tx, user, r.problemReportId, "deleted");
  await audit(tx, user, "delete", "maintenance", { id, vehicleId: r.vehicleId, label: text });
  return r;
}
