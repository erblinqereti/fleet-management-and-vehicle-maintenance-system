import type { CurrentUser } from "../auth";
import { db } from "../db";
import { serviceIntervals } from "../schema";
import { getToday } from "../settings";
import { categoryOptions, providerOptions, vehicleOptions } from "./lists";

export async function maintenanceFormOptions(user: CurrentUser) {
  const [vehicles, categories, providers, intervals, today] = await Promise.all([
    vehicleOptions(user), categoryOptions(), providerOptions(),
    db.select({ categoryId: serviceIntervals.categoryId, vehicleId: serviceIntervals.vehicleId, intervalKm: serviceIntervals.intervalKm, intervalMonths: serviceIntervals.intervalMonths, enabled: serviceIntervals.enabled }).from(serviceIntervals),
    getToday(),
  ]);
  return { vehicles, categories: categories.filter((c) => c.active).map(({ id, name, isRepair, appliesToElectric }) => ({ id, name, isRepair, appliesToElectric })), providers, intervals, today };
}
