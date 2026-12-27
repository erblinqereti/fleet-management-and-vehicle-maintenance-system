import { asc, eq } from "drizzle-orm";
import { db } from "../db";
import { departments, users, vehicles } from "../schema";

export async function vehicleFormOptions() {
  const [deps, people, brands] = await Promise.all([
    db.select({ value: departments.id, label: departments.name }).from(departments).orderBy(asc(departments.name)),
    db.select({ value: users.id, label: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
    db.selectDistinct({ b: vehicles.manufacturer }).from(vehicles).orderBy(vehicles.manufacturer),
  ]);
  return { departments: deps, drivers: people, brands: brands.map((b) => b.b) };
}
