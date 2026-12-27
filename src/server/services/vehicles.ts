import { and, eq, isNull } from "drizzle-orm";
import type { VehicleStatus } from "../../lib/constants";
import type { VehicleInput } from "../../lib/schemas";
import { registrationKey } from "../../lib/utils";
import { audit, diff } from "../audit";
import type { Tx } from "../db";
import { vehicles, vehicleStatusLog } from "../schema";
import { addReading } from "./mileage";

type Actor = { id: string; name: string } | null;
export const vehicleLabel = (v: { manufacturer: string; model: string; registration: string }) => `${v.registration} · ${v.manufacturer} ${v.model}`;

/** Status changes are logged with start and end, which is what the availability report is built from. */
export async function setVehicleStatus(tx: Tx, vehicleId: string, status: VehicleStatus, at = new Date()) {
  await tx.update(vehicleStatusLog).set({ endedAt: at }).where(and(eq(vehicleStatusLog.vehicleId, vehicleId), isNull(vehicleStatusLog.endedAt)));
  await tx.insert(vehicleStatusLog).values({ vehicleId, status, startedAt: at });
  await tx.update(vehicles).set({ status }).where(eq(vehicles.id, vehicleId));
}

export async function createVehicle(tx: Tx, user: Actor, input: VehicleInput & { mileage: number; mileageDate: string; imageFileId?: string | null; isDemo?: boolean }, source: "initial" | "import" = "initial") {
  const { mileage, mileageDate, ...data } = input;
  const [v] = await tx.insert(vehicles).values({ ...data, registration: data.registration.toUpperCase(), registrationKey: registrationKey(data.registration) }).returning();
  await tx.insert(vehicleStatusLog).values({ vehicleId: v.id, status: v.status });
  await addReading(tx, { vehicleId: v.id, reading: mileage, readingDate: mileageDate, source, userId: user?.id ?? null });
  await audit(tx, user, source === "import" ? "import" : "create", "vehicle", { id: v.id, vehicleId: v.id, label: vehicleLabel(v) });
  return v;
}

export async function updateVehicle(tx: Tx, user: Actor, before: typeof vehicles.$inferSelect, input: VehicleInput & { imageFileId?: string | null }) {
  const { status, ...rest } = input;
  const data = { ...rest, registration: rest.registration.toUpperCase(), registrationKey: registrationKey(rest.registration) };
  const [v] = await tx.update(vehicles).set(data).where(eq(vehicles.id, before.id)).returning();
  if (status !== before.status) await setVehicleStatus(tx, v.id, status);
  await audit(tx, user, "update", "vehicle", { id: v.id, vehicleId: v.id, label: vehicleLabel(v), changes: diff(before, { ...data, status }) });
  return v;
}
