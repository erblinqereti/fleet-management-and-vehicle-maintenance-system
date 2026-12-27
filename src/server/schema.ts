import { sql } from "drizzle-orm";
import {
  boolean, date, index, integer, jsonb, numeric, pgEnum, pgTable, pgView, serial, text, timestamp, uniqueIndex, uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import {
  DOCUMENT_TYPES, EXPENSE_CATEGORIES, FUEL_TYPES, MAINTENANCE_STATUSES, MILEAGE_SOURCES, PRIORITIES, PROBLEM_CATEGORIES,
  PROBLEM_STATUSES, ROLES, TRANSMISSIONS, VEHICLE_CATEGORIES, VEHICLE_STATUSES,
} from "../lib/constants";

export const roleEnum = pgEnum("role", ROLES);
export const fuelEnum = pgEnum("fuel_type", FUEL_TYPES);
export const transmissionEnum = pgEnum("transmission", TRANSMISSIONS);
export const vehicleCategoryEnum = pgEnum("vehicle_category", VEHICLE_CATEGORIES);
export const vehicleStatusEnum = pgEnum("vehicle_status", VEHICLE_STATUSES);
export const maintenanceStatusEnum = pgEnum("maintenance_status", MAINTENANCE_STATUSES);
export const mileageSourceEnum = pgEnum("mileage_source", MILEAGE_SOURCES);
export const expenseCategoryEnum = pgEnum("expense_category", EXPENSE_CATEGORIES);
export const documentTypeEnum = pgEnum("document_type", DOCUMENT_TYPES);
export const problemCategoryEnum = pgEnum("problem_category", PROBLEM_CATEGORIES);
export const priorityEnum = pgEnum("priority", PRIORITIES);
export const problemStatusEnum = pgEnum("problem_status", PROBLEM_STATUSES);

const id = () => uuid("id").primaryKey().defaultRandom();
const day = (name: string) => date(name, { mode: "string" });
const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

export const departments = pgTable("departments", {
  id: id(),
  name: text("name").notNull(),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("departments_name_uq").on(sql`lower(${t.name})`)]);

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  locale: text("locale").notNull().default("en"),
  emailReminders: boolean("email_reminders").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

export const sessions = pgTable("sessions", {
  /** SHA-256 of the cookie token, so a leaked database does not leak usable sessions. */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const loginAttempts = pgTable("login_attempts", {
  id: serial("id").primaryKey(),
  key: text("key").notNull(),
  createdAt: createdAt(),
}, (t) => [index("login_attempts_key_idx").on(t.key, t.createdAt)]);

export const files = pgTable("files", {
  id: id(),
  storageKey: text("storage_key").notNull().unique(),
  originalName: text("original_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const providers = pgTable("providers", {
  id: id(),
  name: text("name").notNull(),
  contactPerson: text("contact_person"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  notes: text("notes"),
  archived: boolean("archived").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("providers_name_trgm").using("gin", t.name.op("gin_trgm_ops"))]);

export const vehicles = pgTable("vehicles", {
  id: id(),
  manufacturer: text("manufacturer").notNull(),
  model: text("model").notNull(),
  registration: text("registration").notNull(),
  /** Upper-case letters and digits only. Unique, so "01-123-AB" and "01 123 ab" are the same vehicle. */
  registrationKey: text("registration_key").notNull().unique("vehicles_registration_uq"),
  vin: text("vin").unique("vehicles_vin_uq"),
  year: integer("year"),
  category: vehicleCategoryEnum("category").notNull().default("car"),
  fuelType: fuelEnum("fuel_type").notNull(),
  engineSize: text("engine_size"),
  transmission: transmissionEnum("transmission"),
  departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
  driverId: uuid("driver_id").references(() => users.id, { onDelete: "set null" }),
  /** For drivers without a login. */
  driverName: text("driver_name"),
  status: vehicleStatusEnum("status").notNull().default("operational"),
  currentMileage: integer("current_mileage").notNull().default(0),
  previousMileage: integer("previous_mileage"),
  mileageDate: day("mileage_date"),
  purchaseDate: day("purchase_date"),
  purchasePrice: money("purchase_price"),
  insuranceExpiry: day("insurance_expiry"),
  registrationExpiry: day("registration_expiry"),
  inspectionExpiry: day("inspection_expiry"),
  notes: text("notes"),
  imageFileId: uuid("image_file_id").references(() => files.id, { onDelete: "set null" }),
  qrToken: uuid("qr_token").notNull().defaultRandom().unique(),
  isDemo: boolean("is_demo").notNull().default(false),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("vehicles_driver_idx").on(t.driverId),
  index("vehicles_department_idx").on(t.departmentId),
  index("vehicles_search_trgm").using("gin", sql`(${t.manufacturer} || ' ' || ${t.model}) gin_trgm_ops`),
]);

export const vehicleStatusLog = pgTable("vehicle_status_log", {
  id: id(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  status: vehicleStatusEnum("status").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
}, (t) => [index("vehicle_status_log_idx").on(t.vehicleId, t.startedAt)]);

export const maintenanceCategories = pgTable("maintenance_categories", {
  id: id(),
  name: text("name").notNull(),
  /** Repairs show under "Repairs" in the vehicle profile and count towards the health score. */
  isRepair: boolean("is_repair").notNull().default(false),
  /** Costs in this category are reported as tyres instead of parts and labour. */
  isTires: boolean("is_tires").notNull().default(false),
  /** False for work that electric vehicles never need, such as engine oil. */
  appliesToElectric: boolean("applies_to_electric").notNull().default(true),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(100),
}, (t) => [uniqueIndex("maintenance_categories_name_uq").on(sql`lower(${t.name})`)]);

/** vehicleId null = fleet default. A row with a vehicle overrides the default for that vehicle. */
export const serviceIntervals = pgTable("service_intervals", {
  id: id(),
  categoryId: uuid("category_id").notNull().references(() => maintenanceCategories.id, { onDelete: "cascade" }),
  vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "cascade" }),
  intervalKm: integer("interval_km"),
  intervalMonths: integer("interval_months"),
  enabled: boolean("enabled").notNull().default(true),
}, (t) => [
  uniqueIndex("service_intervals_default_uq").on(t.categoryId).where(sql`${t.vehicleId} is null`),
  uniqueIndex("service_intervals_vehicle_uq").on(t.categoryId, t.vehicleId).where(sql`${t.vehicleId} is not null`),
]);

export const problemReports = pgTable("problem_reports", {
  id: id(),
  number: serial("number").notNull().unique(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  category: problemCategoryEnum("category").notNull(),
  description: text("description").notNull(),
  mileage: integer("mileage"),
  priority: priorityEnum("priority").notNull().default("medium"),
  status: problemStatusEnum("status").notNull().default("open"),
  resolutionNote: text("resolution_note"),
  reportedBy: uuid("reported_by").references(() => users.id, { onDelete: "set null" }),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("problem_reports_vehicle_idx").on(t.vehicleId), index("problem_reports_status_idx").on(t.status)]);

/** One row covers both an appointment and, once completed, the service record. */
export const maintenanceRecords = pgTable("maintenance_records", {
  id: id(),
  number: serial("number").notNull().unique(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").notNull().references(() => maintenanceCategories.id, { onDelete: "restrict" }),
  status: maintenanceStatusEnum("status").notNull().default("scheduled"),
  description: text("description").notNull().default(""),
  scheduledDate: day("scheduled_date"),
  scheduledTime: text("scheduled_time"),
  serviceDate: day("service_date"),
  mileage: integer("mileage"),
  partsCost: money("parts_cost").notNull().default(0),
  laborCost: money("labor_cost").notNull().default(0),
  totalCost: money("total_cost").notNull().default(0),
  providerId: uuid("provider_id").references(() => providers.id, { onDelete: "set null" }),
  mechanic: text("mechanic"),
  invoiceNumber: text("invoice_number"),
  nextServiceDate: day("next_service_date"),
  nextServiceMileage: integer("next_service_mileage"),
  notes: text("notes"),
  problemReportId: uuid("problem_report_id").references((): AnyPgColumn => problemReports.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("maintenance_vehicle_date_idx").on(t.vehicleId, t.serviceDate),
  index("maintenance_last_service_idx").on(t.vehicleId, t.categoryId, t.serviceDate).where(sql`${t.status} = 'completed'`),
  index("maintenance_service_date_idx").on(t.serviceDate),
  index("maintenance_scheduled_idx").on(t.scheduledDate),
  index("maintenance_status_idx").on(t.status),
  index("maintenance_problem_idx").on(t.problemReportId),
  index("maintenance_search_trgm").using("gin", sql`(${t.description} || ' ' || coalesce(${t.invoiceNumber}, '')) gin_trgm_ops`),
]);

export const mileageLogs = pgTable("mileage_logs", {
  id: id(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  reading: integer("reading").notNull(),
  readingDate: day("reading_date").notNull(),
  source: mileageSourceEnum("source").notNull(),
  isCorrection: boolean("is_correction").notNull().default(false),
  note: text("note"),
  maintenanceId: uuid("maintenance_id").references(() => maintenanceRecords.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("mileage_logs_vehicle_idx").on(t.vehicleId, t.readingDate), index("mileage_logs_maintenance_idx").on(t.maintenanceId)]);

export const expenses = pgTable("expenses", {
  id: id(),
  /** Null for costs that belong to the whole fleet. */
  vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "cascade" }),
  category: expenseCategoryEnum("category").notNull(),
  date: day("date").notNull(),
  amount: money("amount").notNull(),
  liters: numeric("liters", { precision: 10, scale: 2, mode: "number" }),
  description: text("description"),
  providerId: uuid("provider_id").references(() => providers.id, { onDelete: "set null" }),
  invoiceNumber: text("invoice_number"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("expenses_date_idx").on(t.date), index("expenses_vehicle_idx").on(t.vehicleId, t.date)]);

export const documents = pgTable("documents", {
  id: id(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  maintenanceId: uuid("maintenance_id").references(() => maintenanceRecords.id, { onDelete: "set null" }),
  problemReportId: uuid("problem_report_id").references(() => problemReports.id, { onDelete: "cascade" }),
  type: documentTypeEnum("type").notNull(),
  title: text("title").notNull(),
  fileId: uuid("file_id").notNull().references(() => files.id, { onDelete: "restrict" }),
  expiresAt: day("expires_at"),
  notes: text("notes"),
  createdAt: createdAt(),
}, (t) => [
  index("documents_vehicle_idx").on(t.vehicleId),
  index("documents_maintenance_idx").on(t.maintenanceId),
  index("documents_problem_idx").on(t.problemReportId),
  index("documents_file_idx").on(t.fileId),
  index("documents_expiry_idx").on(t.expiresAt),
]);

/** Append-only. Names are copied in so the trail survives deleted users and records. */
export const auditLogs = pgTable("audit_logs", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  userName: text("user_name").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  label: text("label").notNull(),
  changes: jsonb("changes").$type<Record<string, [unknown, unknown]>>(),
  createdAt: createdAt(),
}, (t) => [index("audit_logs_created_idx").on(t.createdAt), index("audit_logs_vehicle_idx").on(t.vehicleId, t.createdAt)]);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/**
 * Every cost in the system, one row per cost type. Completed maintenance is split into
 * parts, labour and the remainder, so nothing is entered (or counted) twice.
 */
export const costLedger = pgView("cost_ledger", {
  source: text("source").$type<"expense" | "maintenance">().notNull(),
  sourceId: uuid("source_id").notNull(),
  vehicleId: uuid("vehicle_id"),
  date: day("date").notNull(),
  category: expenseCategoryEnum("category").notNull(),
  maintenanceCategoryId: uuid("maintenance_category_id"),
  amount: money("amount").notNull(),
}).existing();
