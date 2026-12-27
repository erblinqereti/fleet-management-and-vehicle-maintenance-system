import { z } from "zod";
import {
  DOCUMENT_TYPES, EXPENSE_CATEGORIES, FUEL_TYPES, MAINTENANCE_STATUSES, PRIORITIES, PROBLEM_CATEGORIES, ROLES, TRANSMISSIONS,
  VEHICLE_CATEGORIES, VEHICLE_STATUSES,
} from "./constants";
import { isDay } from "./dates";
import { registrationKey } from "./utils";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
/** Accepts 1234.5, 1.234,50 and 1,234.50. Commas and dots both work as the decimal sign. */
export function parseDecimal(v: unknown) {
  if (typeof v !== "string") return v;
  let s = v.replace(/[\s€]/g, "");
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  if (comma > dot) s = s.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) s = s.replace(/,/g, "");
  return s === "" ? undefined : Number(s);
}
/** Money has two decimals, so "1.234" and "12,500" can only be thousands. */
export const parseAmount = (v: unknown) =>
  typeof v === "string" && /^[\s€]*[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*[\s€]*$/.test(v) ? Number(v.replace(/\D/g, "")) : parseDecimal(v);
const parseWhole = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v.replace(/[\s.,](?=\d{3}(\D|$))/g, ""))) : v);

const text = (max: number) => z.string({ error: "Required" }).trim().min(1, "Required").max(max, "Too long");
const optText = (max: number) => z.preprocess(blank, z.string().trim().max(max, "Too long").optional()).transform((v) => v ?? null);
const whole = (min = 0, max = 5_000_000) =>
  z.preprocess(parseWhole, z.number({ error: (i) => (i.input === undefined ? "Required" : "Enter a whole number") }).int("Enter a whole number").min(min, "Too small").max(max, "Too large"));
const optWhole = (min = 0, max = 5_000_000) =>
  z.preprocess(parseWhole, z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(min, "Too small").max(max, "Too large").optional()).transform((v) => v ?? null);
const optMoney = z.preprocess(parseAmount, z.number({ error: "Enter an amount" }).min(0, "Can not be negative").max(9_999_999, "Too large").optional());
const day = z.string({ error: "Required" }).min(1, "Required").refine(isDay, "Enter a valid date");
const optDay = z.preprocess(blank, z.string().refine(isDay, "Enter a valid date").optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.uuid("Invalid value").optional()).transform((v) => v ?? null);
const reqId = z.preprocess(blank, z.uuid({ error: "Required" }));
const flag = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
const email = z.string({ error: "Required" }).trim().toLowerCase().min(1, "Required").pipe(z.email("Enter a valid email address"));
const password = z.string({ error: "Required" }).min(10, "Use at least 10 characters").max(200, "Too long");

export const vehicleSchema = z.object({
  manufacturer: text(60),
  model: text(80),
  registration: text(20).refine((s) => registrationKey(s).length >= 2, "Enter a valid registration number"),
  vin: optText(40).transform((v) => v?.toUpperCase().replace(/\s/g, "") ?? null),
  year: optWhole(1950, 2100),
  category: z.enum(VEHICLE_CATEGORIES, { error: "Required" }),
  fuelType: z.enum(FUEL_TYPES, { error: "Required" }),
  engineSize: optText(30),
  transmission: z.preprocess(blank, z.enum(TRANSMISSIONS).optional()).transform((v) => v ?? null),
  departmentId: optId,
  driverId: optId,
  driverName: optText(80),
  status: z.enum(VEHICLE_STATUSES, { error: "Required" }),
  purchaseDate: optDay,
  purchasePrice: optMoney.transform((v) => v ?? null),
  insuranceExpiry: optDay,
  registrationExpiry: optDay,
  inspectionExpiry: optDay,
  notes: optText(4000),
});
export type VehicleInput = z.output<typeof vehicleSchema>;
export const newVehicleSchema = vehicleSchema.extend({ mileage: whole(), mileageDate: optDay });

export const mileageSchema = z.object({
  vehicleId: reqId,
  reading: whole(),
  readingDate: day,
  note: optText(300),
  correction: flag,
  confirmed: flag,
  qrToken: z.preprocess(blank, z.uuid().optional()),
});

export const maintenanceSchema = z.object({
  id: z.preprocess(blank, z.uuid().optional()),
  vehicleId: reqId,
  categoryId: reqId,
  status: z.enum(MAINTENANCE_STATUSES, { error: "Required" }),
  description: z.string().trim().max(4000, "Too long").default(""),
  scheduledDate: optDay,
  scheduledTime: z.preprocess(blank, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time").optional()).transform((v) => v ?? null),
  serviceDate: optDay,
  mileage: optWhole(),
  partsCost: optMoney.transform((v) => v ?? 0),
  laborCost: optMoney.transform((v) => v ?? 0),
  totalCost: optMoney,
  providerId: optId,
  mechanic: optText(80),
  invoiceNumber: optText(60),
  nextServiceDate: optDay,
  nextServiceMileage: optWhole(),
  notes: optText(4000),
  problemReportId: optId,
}).transform((v) => ({ ...v, totalCost: v.totalCost ?? Math.round((v.partsCost + v.laborCost) * 100) / 100 }))
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.totalCost + 0.001 < v.partsCost + v.laborCost) fail("totalCost", "The total is lower than parts and labor together");
    if (v.status === "completed") {
      if (!v.serviceDate) fail("serviceDate", "Required");
      if (v.mileage === null) fail("mileage", "Required");
      if (v.serviceDate && v.nextServiceDate && v.nextServiceDate <= v.serviceDate) fail("nextServiceDate", "Must be after the service date");
      if (v.mileage !== null && v.nextServiceMileage !== null && v.nextServiceMileage <= v.mileage) fail("nextServiceMileage", "Must be higher than the mileage at service");
    } else if (!v.scheduledDate) fail("scheduledDate", "Required");
  });
export type MaintenanceInput = z.output<typeof maintenanceSchema>;

export const expenseSchema = z.object({
  id: z.preprocess(blank, z.uuid().optional()),
  vehicleId: optId,
  category: z.enum(EXPENSE_CATEGORIES, { error: "Required" }),
  date: day,
  amount: z.preprocess(parseAmount, z.number({ error: (i) => (i.input === undefined ? "Required" : "Enter an amount") }).positive("Must be more than zero").max(9_999_999, "Too large")),
  liters: z.preprocess(parseDecimal, z.number({ error: "Enter an amount" }).min(0, "Can not be negative").max(9_999_999, "Too large").optional()).transform((v) => v || null),
  description: optText(500),
  providerId: optId,
  invoiceNumber: optText(60),
});

export const documentSchema = z.object({
  vehicleId: reqId,
  maintenanceId: optId,
  type: z.enum(DOCUMENT_TYPES, { error: "Required" }),
  title: optText(120),
  expiresAt: optDay,
  notes: optText(500),
});
export const documentEditSchema = z.object({ id: reqId, type: z.enum(DOCUMENT_TYPES), title: text(120), expiresAt: optDay, notes: optText(500) });

export const problemSchema = z.object({
  vehicleId: reqId,
  category: z.enum(PROBLEM_CATEGORIES, { error: "Required" }),
  description: text(4000),
  mileage: optWhole(),
  priority: z.enum(PRIORITIES, { error: "Required" }),
  qrToken: z.preprocess(blank, z.uuid().optional()),
});

export const providerSchema = z.object({
  id: z.preprocess(blank, z.uuid().optional()),
  name: text(100), contactPerson: optText(80), phone: optText(40),
  email: z.preprocess(blank, z.email("Enter a valid email address").optional()).transform((v) => v ?? null),
  address: optText(200), notes: optText(1000),
});

export const intervalFields = { intervalKm: optWhole(1, 1_000_000), intervalMonths: optWhole(1, 600) };
export const categorySchema = z.object({
  id: z.preprocess(blank, z.uuid().optional()),
  name: text(80), isRepair: flag, isTires: flag, appliesToElectric: flag, active: flag, ...intervalFields,
});

export const loginSchema = z.object({ email, password: z.string().min(1, "Required").max(200), next: z.string().optional() });
export const setupSchema = z.object({ companyName: text(80), name: text(80), email, password });
export const userSchema = z.object({
  id: z.preprocess(blank, z.uuid().optional()),
  name: text(80), email, role: z.enum(ROLES, { error: "Required" }), active: flag, emailReminders: flag,
  password: z.preprocess(blank, password.optional()),
});
export const changePasswordSchema = z.object({ current: z.string().min(1, "Required"), password, repeat: z.string() })
  .refine((v) => v.password === v.repeat, { path: ["repeat"], message: "The passwords do not match" })
  .refine((v) => v.password !== v.current, { path: ["password"], message: "Choose a password that is different from the current one" });
export const idSchema = z.object({ id: reqId });
export { day as daySchema, optText, text as textSchema };
