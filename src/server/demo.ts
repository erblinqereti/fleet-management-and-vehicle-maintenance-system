import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { addDays, addMonths, startOfMonth, type Day } from "../lib/dates";
import { registrationKey } from "../lib/utils";
import { audit } from "./audit";
import { db, type Tx } from "./db";
import { ActionError } from "./field-error";
import { departments, documents, expenses, maintenanceCategories, maintenanceRecords, mileageLogs, problemReports, providers, users, vehicles, vehicleStatusLog } from "./schema";
import { refreshMileage } from "./services/mileage";
import { removeUnusedFiles } from "./storage";

/** Same numbers every time, so screenshots and tests are repeatable. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

type Model = [make: string, model: string, category: "car" | "van" | "suv" | "pickup" | "truck", fuel: "diesel" | "petrol" | "hybrid" | "electric", engine: string | null, price: number];
const MODELS: Model[] = [
  ["Volkswagen", "Golf 8", "car", "diesel", "2.0 TDI", 27500], ["Volkswagen", "Transporter T6", "van", "diesel", "2.0 TDI", 38900], ["Volkswagen", "Caddy", "van", "diesel", "2.0 TDI", 26400],
  ["Škoda", "Octavia", "car", "diesel", "1.6 TDI", 23900], ["Škoda", "Superb", "car", "diesel", "2.0 TDI", 33500], ["Mercedes-Benz", "Sprinter 316", "van", "diesel", "2.1 CDI", 46500],
  ["Mercedes-Benz", "Vito 114", "van", "diesel", "2.0 CDI", 37200], ["Ford", "Transit Custom", "van", "diesel", "2.0 TDCi", 34800], ["Ford", "Ranger", "pickup", "diesel", "2.0 TDCi", 39900],
  ["Renault", "Kangoo", "van", "diesel", "1.5 dCi", 19800], ["Toyota", "Corolla", "car", "hybrid", "1.8 Hybrid", 25900], ["Toyota", "Hilux", "pickup", "diesel", "2.4 D-4D", 36700],
  ["Hyundai", "Kona Electric", "suv", "electric", null, 35400], ["Dacia", "Duster", "suv", "petrol", "1.3 TCe", 18900], ["Iveco", "Daily 35S", "truck", "diesel", "3.0 HPI", 48800],
];
const DRIVERS = ["Arben Krasniqi", "Blerim Gashi", "Dafina Hoxha", "Driton Berisha", "Elira Shala", "Fatos Morina", "Gent Bytyqi", "Hana Rexhepi", "Ilir Kelmendi", "Jeta Osmani", "Kushtrim Zeka", "Liridon Thaçi", "Mirela Dushi", "Petrit Hyseni", "Rina Mustafa", "Valon Ahmeti"];
const DEPARTMENTS = ["Sales", "Logistics", "Field Service", "Administration", "Construction"];
const PROVIDERS: [string, string, string][] = [["Auto Servis Prishtina (demo)", "+383 44 000 101", "Rr. Industriale 14"], ["Bosch Car Service (demo)", "+383 44 000 102", "Zona Industriale, Fushë Kosovë"], ["Goma Center (demo)", "+383 44 000 103", "Magjistralja Prishtinë–Ferizaj"], ["Truck & Van Workshop (demo)", "+383 44 000 104", "Rr. e Shkupit 220"]];
const DEMO_VEHICLES = 56;

export async function loadDemo(tx: Tx, user: { id: string; name: string } | null, today: Day, drivers: { id: string }[] = []) {
  if ((await tx.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.isDemo, true)).limit(1)).length) throw new ActionError("Demo data is already loaded.");
  const rnd = random(20260101);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <X>(xs: readonly X[]) => xs[int(0, xs.length - 1)];
  const euro = (a: number, b: number) => int(a * 2, b * 2) / 2;

  await tx.insert(departments).values(DEPARTMENTS.map((name) => ({ name, isDemo: true }))).onConflictDoNothing();
  const deps = await tx.select().from(departments).where(inArray(departments.name, DEPARTMENTS));
  const shops = await tx.insert(providers).values(PROVIDERS.map(([name, phone, address]) => ({ name, phone, address, isDemo: true }))).returning();
  const cats = new Map((await tx.select().from(maintenanceCategories)).map((c) => [c.name, c]));
  const cat = (name: string) => cats.get(name);

  for (let i = 0; i < DEMO_VEHICLES; i++) {
    const [manufacturer, model, category, fuelType, engineSize, price] = MODELS[i % MODELS.length];
    const age = int(1, 8), kmPerMonth = int(900, 3200), months = 26;
    const purchaseDate = addDays(addMonths(today, -age * 12), -int(0, 200));
    let km = Math.max(1500, Math.round((age - 1.5) * 12 * kmPerMonth));
    const registration = `${String(int(1, 7)).padStart(2, "0")}-${100 + i * 13}-${pick(["AB", "CD", "EF", "GH", "KL"])}`;
    const outOfDate = i % 14 === 5; // nobody has reported mileage for a while
    const status = i % 19 === 7 ? "in_maintenance" : i === 33 ? "out_of_service" : "operational";
    const expiry = () => addDays(today, i % 13 === 4 ? int(-20, 25) : int(35, 360));
    const [v] = await tx.insert(vehicles).values({
      manufacturer, model, category, fuelType, engineSize, registration, registrationKey: registrationKey(registration), isDemo: true, status,
      vin: `DEMO${String(100000 + i * 7919).padStart(13, "0")}`, year: Number(purchaseDate.slice(0, 4)), transmission: rnd() > 0.45 ? "manual" : "automatic",
      departmentId: deps.length ? pick(deps).id : null, driverId: i < drivers.length * 3 ? drivers[i % drivers.length].id : null, driverName: i < drivers.length * 3 ? null : rnd() > 0.15 ? pick(DRIVERS) : null,
      purchaseDate, purchasePrice: price + int(-20, 20) * 50, insuranceExpiry: expiry(), registrationExpiry: expiry(), inspectionExpiry: expiry(), notes: "Demo vehicle with invented data.",
    }).returning();

    const logs: (typeof mileageLogs.$inferInsert)[] = [], costs: (typeof expenses.$inferInsert)[] = [], jobs: (typeof maintenanceRecords.$inferInsert)[] = [];
    // Slightly long intervals on some vehicles are what makes a few services come out overdue.
    const slack = i % 7 === 3 ? 1.18 : 0.97;
    const plan = [
      { name: "Engine oil replacement", every: 10_000 * slack, cost: [70, 140], next: int(0, 6000) }, { name: "Oil filter replacement", every: 10_000 * slack, cost: [12, 28], next: 0 },
      { name: "Air filter replacement", every: 30_000, cost: [20, 45], next: int(0, 9000) }, { name: "Cabin filter replacement", every: 19_000, cost: [15, 40], next: int(0, 9000) },
      { name: "Brake pads", every: 45_000, cost: [90, 210], next: int(4000, 30_000) }, { name: "Tires", every: 50_000, cost: [320, 780], next: int(4000, 35_000) },
      { name: "General inspection", every: kmPerMonth * 11.6, cost: [35, 70], next: int(0, 8000) }, { name: "Brake fluid", every: kmPerMonth * 23, cost: [40, 70], next: int(0, 14_000) },
    ].filter((p) => cat(p.name) && (fuelType !== "electric" || cat(p.name)!.appliesToElectric)).map((p) => ({ ...p, next: km + p.next }));
    plan.filter((p) => p.name === "Oil filter replacement").forEach((p) => (p.next = plan[0].next));

    for (let m = -months; m <= 0; m++) {
      const month = addMonths(startOfMonth(today), m);
      const day = addDays(month, int(1, 24));
      if (day > today || (outOfDate && day > addDays(today, -70))) break;
      km += Math.round(kmPerMonth * (0.75 + rnd() * 0.5));
      logs.push({ vehicleId: v.id, reading: km, readingDate: day, source: m === -months ? "initial" : "manual" });
      if (fuelType !== "electric") {
        const liters = Math.round((kmPerMonth / 100) * (category === "car" ? 6.2 : 9.4) * (0.85 + rnd() * 0.3));
        costs.push({ vehicleId: v.id, category: "fuel", date: day, amount: Math.round(liters * (1.38 + rnd() * 0.16) * 100) / 100, liters, description: "Fuel card, monthly total" });
      }
      for (const p of plan) {
        if (km < p.next) continue;
        p.next = km + p.every;
        const total = euro(p.cost[0], p.cost[1]), labor = Math.round(total * 0.35);
        jobs.push({
          vehicleId: v.id, categoryId: cat(p.name)!.id, status: "completed", description: `${p.name} done at the regular interval.`, serviceDate: day, mileage: km, partsCost: total - labor, laborCost: labor, totalCost: total,
          providerId: pick(shops).id, invoiceNumber: `DEMO-${month.slice(0, 4)}-${int(1000, 9999)}`, completedAt: new Date(day + "T14:00:00Z"),
        });
      }
      if (rnd() < 0.035) {
        const [name, text, lo, hi] = pick([["Suspension", "Front shock absorbers and control arm bushings replaced.", 180, 640], ["Electrical repairs", "Alternator and wiring repaired.", 90, 420], ["Engine repairs", "Turbo hose and sensor replaced.", 220, 1350], ["Transmission repairs", "Clutch kit replaced.", 380, 1450]] as const);
        const c = cat(name);
        if (c && (fuelType !== "electric" || c.appliesToElectric)) {
          const total = euro(lo, hi), labor = Math.round(total * 0.4);
          jobs.push({ vehicleId: v.id, categoryId: c.id, status: "completed", description: text, serviceDate: day, mileage: km, partsCost: total - labor, laborCost: labor, totalCost: total, providerId: pick(shops).id, invoiceNumber: `DEMO-${month.slice(0, 4)}-${int(1000, 9999)}`, completedAt: new Date(day + "T14:00:00Z") });
        }
      }
      if ((m + months) % 12 === i % 12) {
        costs.push({ vehicleId: v.id, category: "insurance", date: day, amount: euro(260, 620), description: "Annual insurance" },
          { vehicleId: v.id, category: "registration", date: day, amount: euro(70, 130), description: "Annual registration" }, { vehicleId: v.id, category: "inspection", date: day, amount: euro(25, 45), description: "Technical inspection fee" });
      }
    }
    await tx.insert(mileageLogs).values(logs);
    if (costs.length) await tx.insert(expenses).values(costs);

    if (status === "in_maintenance") jobs.push({ vehicleId: v.id, categoryId: cat("Engine repairs")?.id ?? jobs[0].categoryId, status: "in_progress", description: "Diagnosis and repair in the workshop.", scheduledDate: addDays(today, -int(1, 4)), scheduledTime: "08:30", providerId: pick(shops).id });
    else if (i % 4 === 1) jobs.push({ vehicleId: v.id, categoryId: cat(pick(["General inspection", "Brake pads", "Tires", "Battery"]))?.id ?? jobs[0].categoryId, status: i % 20 === 1 ? "postponed" : "scheduled", description: "Planned appointment.", scheduledDate: addDays(today, int(0, 32)), scheduledTime: pick(["08:00", "09:30", "11:00", "14:00"]), providerId: pick(shops).id });
    if (jobs.length) await tx.insert(maintenanceRecords).values(jobs);
    await refreshMileage(tx, v.id);

    const started = new Date(addMonths(today, -6) + "T08:00:00Z");
    const history: (typeof vehicleStatusLog.$inferInsert)[] = [];
    let at = started;
    for (const j of jobs.filter((x) => x.serviceDate && x.serviceDate > addMonths(today, -6) && x.totalCost! > 200)) {
      const down = new Date(j.serviceDate + "T07:00:00Z"), up = new Date(down.getTime() + int(1, 5) * 86_400_000);
      if (down <= at || up > new Date(today + "T00:00:00Z")) continue;
      history.push({ vehicleId: v.id, status: "operational", startedAt: at, endedAt: down }, { vehicleId: v.id, status: "in_maintenance", startedAt: down, endedAt: up });
      at = up;
    }
    if (status !== "operational") {
      const down = new Date(addDays(today, -int(1, 4)) + "T08:30:00Z");
      if (down > at) { history.push({ vehicleId: v.id, status: "operational", startedAt: at, endedAt: down }); at = down; }
    }
    await tx.insert(vehicleStatusLog).values([...history, { vehicleId: v.id, status, startedAt: at }]);

    if (i % 9 === 2) {
      const [c, description, priority] = pick([["warning_light", "Engine light came on during the drive and stays on.", "high"], ["noise", "Squeaking noise from the front left when turning.", "medium"], ["brakes", "Brake pedal feels soft since yesterday.", "critical"], ["tires", "Rear right tire loses pressure every few days.", "medium"], ["accident", "Small dent and scratch on the rear bumper from parking.", "low"]] as const);
      await tx.insert(problemReports).values({ vehicleId: v.id, category: c, description, priority, status: i % 18 === 2 ? "in_review" : "open", reportedBy: drivers[0]?.id ?? user?.id ?? null, createdAt: new Date(Date.now() - int(2, 160) * 3_600_000) });
    }
  }
  await audit(tx, user, "create", "database", { label: "Demo data" });
}

export async function removeDemo(user: { id: string; name: string }) {
  const fileIds = await db.transaction(async (tx) => {
    const demo = and(eq(vehicles.isDemo, true));
    const ids = await tx.select({ id: documents.fileId }).from(documents).innerJoin(vehicles, eq(vehicles.id, documents.vehicleId)).where(demo);
    const images = await tx.select({ id: vehicles.imageFileId }).from(vehicles).where(and(demo, isNotNull(vehicles.imageFileId)));
    await tx.delete(vehicles).where(demo);
    await tx.delete(providers).where(eq(providers.isDemo, true));
    await tx.delete(departments).where(eq(departments.isDemo, true));
    // Never the account that is pressing the button.
    for (const u of await tx.select().from(users).where(eq(users.isDemo, true))) if (u.id !== user.id) await tx.delete(users).where(eq(users.id, u.id));
    await audit(tx, user, "delete", "database", { label: "Demo data" });
    return [...ids, ...images].map((f) => f.id);
  });
  await removeUnusedFiles(fileIds);
}
