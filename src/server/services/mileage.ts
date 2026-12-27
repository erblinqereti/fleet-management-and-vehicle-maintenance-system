import { and, asc, desc, eq, gt, lt, lte, ne, isNull, or } from "drizzle-orm";
import type { MileageSource } from "../../lib/constants";
import type { Day } from "../../lib/dates";
import type { Tx } from "../db";
import { mileageLogs, vehicles } from "../schema";

/** The newest reading is the current one. The vehicle row keeps a copy so lists stay fast. */
export async function refreshMileage(tx: Tx, vehicleId: string) {
  const [current, previous] = await tx.select().from(mileageLogs).where(eq(mileageLogs.vehicleId, vehicleId))
    .orderBy(desc(mileageLogs.readingDate), desc(mileageLogs.createdAt)).limit(2);
  await tx.update(vehicles).set({
    currentMileage: current?.reading ?? 0, mileageDate: current?.readingDate ?? null, previousMileage: previous?.reading ?? null,
  }).where(eq(vehicles.id, vehicleId));
}

/** An odometer only goes up: the reading must fit between the ones before and after its date. */
export async function readingConflict(tx: Tx, vehicleId: string, date: Day, reading: number, opts: { sameDay: boolean; ignoreMaintenanceId?: string }) {
  const own = and(
    eq(mileageLogs.vehicleId, vehicleId),
    opts.ignoreMaintenanceId ? or(isNull(mileageLogs.maintenanceId), ne(mileageLogs.maintenanceId, opts.ignoreMaintenanceId)) : undefined,
  );
  const [before] = await tx.select().from(mileageLogs)
    .where(and(own, (opts.sameDay ? lte : lt)(mileageLogs.readingDate, date)))
    .orderBy(desc(mileageLogs.readingDate), desc(mileageLogs.createdAt)).limit(1);
  if (before && reading < before.reading) return { kind: "low" as const, reading: before.reading, date: before.readingDate };
  const [after] = await tx.select().from(mileageLogs).where(and(own, gt(mileageLogs.readingDate, date)))
    .orderBy(asc(mileageLogs.readingDate), asc(mileageLogs.createdAt)).limit(1);
  if (after && reading > after.reading) return { kind: "high" as const, reading: after.reading, date: after.readingDate };
  return null;
}

export async function addReading(tx: Tx, r: {
  vehicleId: string; reading: number; readingDate: Day; source: MileageSource; userId: string | null;
  note?: string | null; isCorrection?: boolean; maintenanceId?: string;
}) {
  await tx.insert(mileageLogs).values(r);
  await refreshMileage(tx, r.vehicleId);
}
