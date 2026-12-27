import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql, sum, type AnyColumn, type SQL, type SQLWrapper } from "drizzle-orm";
import {
  DOCUMENT_TYPES, EXPENSE_CATEGORIES, FUEL_TYPES, MAINTENANCE_STATUSES, OPEN_PROBLEM_STATUSES, PRIORITIES, PROBLEM_STATUSES,
  VEHICLE_CATEGORIES, VEHICLE_STATUSES,
} from "../../lib/constants";
import { isDay } from "../../lib/dates";
import { can } from "../../lib/permissions";
import { isUuid, oneOf, param, registrationKey, type SearchParams } from "../../lib/utils";
import { vehicleScope, type CurrentUser } from "../auth";
import { db } from "../db";
import {
  auditLogs, costLedger, departments, documents, expenses, files, maintenanceCategories, maintenanceRecords, problemReports, providers, users, vehicles,
} from "../schema";

export const PAGE_SIZE = 25;
const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/** Reads ?page, ?sort and ?dir. Only columns listed in `columns` can be sorted on. */
export function paging<C extends Record<string, SQLWrapper>>(sp: SearchParams, columns: C, fallback: SQL[]) {
  const page = Math.max(1, Math.min(10_000, Number(param(sp, "page")) || 1));
  const sort = oneOf(param(sp, "sort"), Object.keys(columns));
  const order = sort ? [param(sp, "dir") === "desc" ? sql`${columns[sort]} desc nulls last` : sql`${columns[sort]} asc nulls last`, ...fallback] : fallback;
  return { page, order, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
}
const eqIf = (column: AnyColumn, value: string | undefined) => (value ? eq(column, value) : undefined);
const range = (column: AnyColumn, sp: SearchParams) => {
  const from = param(sp, "from"), to = param(sp, "to");
  return and(isDay(from) ? gte(column, from) : undefined, isDay(to) ? lte(column, to) : undefined);
};
const idParam = (sp: SearchParams, key: string) => { const v = param(sp, key); return isUuid(v) ? v : undefined; };

export const vehicleMatches = (q: string) => {
  const key = registrationKey(q);
  return or(
    ilike(sql`(${vehicles.manufacturer} || ' ' || ${vehicles.model})`, like(q)),
    key ? ilike(vehicles.registrationKey, like(key)) : undefined,
    key ? ilike(vehicles.vin, like(key)) : undefined,
  );
};
const vehicleCols = { registration: vehicles.registration, manufacturer: vehicles.manufacturer, model: vehicles.model };
export const driverSql = sql<string | null>`coalesce(${users.name}, ${vehicles.driverName})`;

export async function listVehicles(user: CurrentUser, sp: SearchParams, opts: { all?: boolean; ids?: string[] } = {}) {
  const q = param(sp, "q"), status = oneOf(param(sp, "status"), VEHICLE_STATUSES);
  const brand = param(sp, "brand"), model = param(sp, "model"), department = idParam(sp, "department");
  const fuel = oneOf(param(sp, "fuel"), FUEL_TYPES), category = oneOf(param(sp, "category"), VEHICLE_CATEGORIES);
  const where = and(
    vehicleScope(user),
    param(sp, "archived") === "1" && can(user, "vehicles.manage") ? isNotNull(vehicles.archivedAt) : isNull(vehicles.archivedAt),
    q ? or(vehicleMatches(q), ilike(vehicles.driverName, like(q)), ilike(users.name, like(q))) : undefined,
    eqIf(vehicles.status, status), brand ? eq(vehicles.manufacturer, brand) : undefined, model ? eq(vehicles.model, model) : undefined,
    eqIf(vehicles.departmentId, department), eqIf(vehicles.fuelType, fuel), eqIf(vehicles.category, category),
    opts.ids ? (opts.ids.length ? inArray(vehicles.id, opts.ids) : sql`false`) : undefined,
  );
  const p = paging(sp, {
    registration: vehicles.registration, vehicle: sql`${vehicles.manufacturer} || ' ' || ${vehicles.model}`, mileage: vehicles.currentMileage,
    year: vehicles.year, department: departments.name, driver: driverSql, status: vehicles.status,
  }, [asc(vehicles.manufacturer), asc(vehicles.model), asc(vehicles.registration)]);
  const base = db.select({ v: vehicles, department: departments.name, driver: driverSql }).from(vehicles)
    .leftJoin(departments, eq(departments.id, vehicles.departmentId)).leftJoin(users, eq(users.id, vehicles.driverId))
    .where(where).orderBy(...p.order).$dynamic();
  const [rows, [{ total }]] = await Promise.all([
    opts.all ? base : base.limit(p.limit).offset(p.offset),
    db.select({ total: count() }).from(vehicles).leftJoin(users, eq(users.id, vehicles.driverId)).where(where),
  ]);
  return { rows, total, page: p.page };
}

export async function vehicleFilterOptions() {
  const [models, deps] = await Promise.all([
    db.selectDistinct({ manufacturer: vehicles.manufacturer, model: vehicles.model }).from(vehicles).orderBy(vehicles.manufacturer, vehicles.model),
    db.select().from(departments).orderBy(departments.name),
  ]);
  return { brands: [...new Set(models.map((m) => m.manufacturer))], models, departments: deps };
}

/** For pickers: every vehicle the user may choose. */
export const vehicleOptions = (user: CurrentUser) => db
  .select({ id: vehicles.id, ...vehicleCols, mileage: vehicles.currentMileage, fuelType: vehicles.fuelType })
  .from(vehicles).where(and(vehicleScope(user), isNull(vehicles.archivedAt))).orderBy(vehicles.registration);
export type VehicleOption = Awaited<ReturnType<typeof vehicleOptions>>[number];
export const providerOptions = () => db.select({ id: providers.id, name: providers.name }).from(providers).where(eq(providers.archived, false)).orderBy(providers.name);
export const categoryOptions = () => db.select().from(maintenanceCategories).orderBy(maintenanceCategories.sortOrder, maintenanceCategories.name);

export async function listMaintenance(sp: SearchParams, opts: { vehicleId?: string; repair?: boolean; all?: boolean } = {}) {
  const q = param(sp, "q"), status = oneOf(param(sp, "status"), MAINTENANCE_STATUSES);
  const category = idParam(sp, "category"), vehicle = opts.vehicleId ?? idParam(sp, "vehicle"), provider = idParam(sp, "provider");
  const number = q?.match(/^(?:MR-?)?0*(\d{1,9})$/i)?.[1];
  const effectiveDate = sql`coalesce(${maintenanceRecords.serviceDate}, ${maintenanceRecords.scheduledDate})`;
  const from = param(sp, "from"), to = param(sp, "to");
  const where = and(
    eqIf(maintenanceRecords.status, status), eqIf(maintenanceRecords.categoryId, category),
    eqIf(maintenanceRecords.vehicleId, vehicle), eqIf(maintenanceRecords.providerId, provider),
    opts.repair === undefined ? undefined : eq(maintenanceCategories.isRepair, opts.repair),
    isDay(from) ? sql`${effectiveDate} >= ${from}` : undefined, isDay(to) ? sql`${effectiveDate} <= ${to}` : undefined,
    q ? or(
      ilike(sql`(${maintenanceRecords.description} || ' ' || coalesce(${maintenanceRecords.invoiceNumber}, ''))`, like(q)),
      vehicleMatches(q), ilike(providers.name, like(q)), ilike(maintenanceCategories.name, like(q)),
      number ? eq(maintenanceRecords.number, Number(number)) : undefined,
    ) : undefined,
  );
  const p = paging(sp, {
    number: maintenanceRecords.number, vehicle: vehicles.registration, category: maintenanceCategories.name, date: effectiveDate,
    mileage: maintenanceRecords.mileage, cost: maintenanceRecords.totalCost, status: maintenanceRecords.status, provider: providers.name,
  }, [sql`${effectiveDate} desc nulls last`, desc(maintenanceRecords.number)]);
  const base = db.select({ m: maintenanceRecords, vehicle: vehicleCols, category: maintenanceCategories.name, isRepair: maintenanceCategories.isRepair, provider: providers.name })
    .from(maintenanceRecords).innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId))
    .innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId))
    .leftJoin(providers, eq(providers.id, maintenanceRecords.providerId)).where(where).orderBy(...p.order).$dynamic();
  const [rows, [totals]] = await Promise.all([
    opts.all ? base : base.limit(p.limit).offset(p.offset),
    db.select({ total: count(), cost: sql<number>`coalesce(sum(${maintenanceRecords.totalCost}) filter (where ${maintenanceRecords.status} = 'completed'), 0)::float8` })
      .from(maintenanceRecords).innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId))
      .innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId))
      .leftJoin(providers, eq(providers.id, maintenanceRecords.providerId)).where(where),
  ]);
  return { rows, total: totals.total, cost: totals.cost, page: p.page };
}
export type MaintenanceRow = Awaited<ReturnType<typeof listMaintenance>>["rows"][number];

/** All costs, one line per expense or completed service. */
export async function listCosts(sp: SearchParams, opts: { all?: boolean; vehicleId?: string } = {}) {
  const vehicle = opts.vehicleId ?? idParam(sp, "vehicle"), category = oneOf(param(sp, "category"), EXPENSE_CATEGORIES), q = param(sp, "q");
  const where = and(
    eqIf(costLedger.vehicleId, vehicle), eqIf(costLedger.category, category), range(costLedger.date, sp),
    q ? or(ilike(expenses.description, like(q)), ilike(expenses.invoiceNumber, like(q)), ilike(maintenanceRecords.description, like(q)),
      ilike(maintenanceRecords.invoiceNumber, like(q)), ilike(maintenanceCategories.name, like(q)), vehicleMatches(q)) : undefined,
  );
  const p = paging(sp, { date: costLedger.date, vehicle: vehicles.registration, category: costLedger.category, amount: costLedger.amount },
    [desc(costLedger.date), asc(costLedger.sourceId), asc(costLedger.category)]);
  const base = db.select({
    c: { source: costLedger.source, sourceId: costLedger.sourceId, vehicleId: costLedger.vehicleId, date: costLedger.date, category: costLedger.category, amount: costLedger.amount },
    registration: vehicles.registration, manufacturer: vehicles.manufacturer, model: vehicles.model, service: maintenanceCategories.name,
    description: sql<string | null>`coalesce(${expenses.description}, nullif(${maintenanceRecords.description}, ''))`,
    invoice: sql<string | null>`coalesce(${expenses.invoiceNumber}, ${maintenanceRecords.invoiceNumber})`, expense: expenses,
  }).from(costLedger).leftJoin(vehicles, eq(vehicles.id, costLedger.vehicleId))
    .leftJoin(maintenanceCategories, eq(maintenanceCategories.id, costLedger.maintenanceCategoryId))
    .leftJoin(expenses, and(eq(expenses.id, costLedger.sourceId), eq(costLedger.source, "expense")))
    .leftJoin(maintenanceRecords, and(eq(maintenanceRecords.id, costLedger.sourceId), eq(costLedger.source, "maintenance")))
    .where(where).orderBy(...p.order).$dynamic();
  const [rows, [totals]] = await Promise.all([
    opts.all ? base : base.limit(p.limit).offset(p.offset),
    db.select({ total: count(), amount: sql<number>`coalesce(sum(${costLedger.amount}), 0)::float8` })
      .from(costLedger).leftJoin(vehicles, eq(vehicles.id, costLedger.vehicleId))
      .leftJoin(maintenanceCategories, eq(maintenanceCategories.id, costLedger.maintenanceCategoryId))
      .leftJoin(expenses, and(eq(expenses.id, costLedger.sourceId), eq(costLedger.source, "expense")))
      .leftJoin(maintenanceRecords, and(eq(maintenanceRecords.id, costLedger.sourceId), eq(costLedger.source, "maintenance"))).where(where),
  ]);
  return { rows, total: totals.total, amount: totals.amount, page: p.page };
}
export type CostRow = Awaited<ReturnType<typeof listCosts>>["rows"][number];

export async function listDocuments(sp: SearchParams, opts: { vehicleId?: string } = {}) {
  const q = param(sp, "q"), type = oneOf(param(sp, "type"), DOCUMENT_TYPES), vehicle = opts.vehicleId ?? idParam(sp, "vehicle");
  const until = param(sp, "until");
  const where = and(
    eqIf(documents.type, type), eqIf(documents.vehicleId, vehicle), isDay(until) ? lte(documents.expiresAt, until) : undefined,
    q ? or(ilike(documents.title, like(q)), ilike(files.originalName, like(q)), vehicleMatches(q)) : undefined,
  );
  const p = paging(sp, { title: documents.title, vehicle: vehicles.registration, type: documents.type, expires: documents.expiresAt, added: documents.createdAt },
    [desc(documents.createdAt), asc(documents.id)]);
  const base = db.select({ d: documents, vehicle: vehicleCols, file: { id: files.id, name: files.originalName, mime: files.mime, size: files.size } })
    .from(documents).innerJoin(vehicles, eq(vehicles.id, documents.vehicleId)).innerJoin(files, eq(files.id, documents.fileId))
    .where(where).orderBy(...p.order).$dynamic();
  const [rows, [{ total }]] = await Promise.all([
    opts.vehicleId ? base : base.limit(p.limit).offset(p.offset),
    db.select({ total: count() }).from(documents).innerJoin(vehicles, eq(vehicles.id, documents.vehicleId)).innerJoin(files, eq(files.id, documents.fileId)).where(where),
  ]);
  return { rows, total, page: p.page };
}
export type DocumentRow = Awaited<ReturnType<typeof listDocuments>>["rows"][number];

export async function listProblems(user: CurrentUser, sp: SearchParams, opts: { vehicleId?: string; limit?: number } = {}) {
  const q = param(sp, "q"), statusParam = param(sp, "status"), status = oneOf(statusParam, PROBLEM_STATUSES);
  const priority = oneOf(param(sp, "priority"), PRIORITIES), vehicle = opts.vehicleId ?? idParam(sp, "vehicle");
  const where = and(
    can(user, "problems.review") ? undefined : or(eq(problemReports.reportedBy, user.id), vehicleScope(user)),
    status ? eq(problemReports.status, status) : statusParam === "active" ? inArray(problemReports.status, [...OPEN_PROBLEM_STATUSES]) : undefined,
    eqIf(problemReports.priority, priority), eqIf(problemReports.vehicleId, vehicle),
    q ? or(ilike(problemReports.description, like(q)), vehicleMatches(q)) : undefined,
  );
  const p = paging(sp, { number: problemReports.number, vehicle: vehicles.registration, priority: problemReports.priority, status: problemReports.status, date: problemReports.createdAt },
    [desc(problemReports.createdAt), desc(problemReports.number)]);
  const [rows, [{ total }]] = await Promise.all([
    db.select({ p: problemReports, vehicle: vehicleCols, reporter: users.name }).from(problemReports)
      .innerJoin(vehicles, eq(vehicles.id, problemReports.vehicleId)).leftJoin(users, eq(users.id, problemReports.reportedBy))
      .where(where).orderBy(...p.order).limit(opts.limit ?? p.limit).offset(p.offset),
    db.select({ total: count() }).from(problemReports).innerJoin(vehicles, eq(vehicles.id, problemReports.vehicleId)).where(where),
  ]);
  return { rows, total, page: p.page };
}
export type ProblemRow = Awaited<ReturnType<typeof listProblems>>["rows"][number];

export async function listActivity(sp: SearchParams, opts: { vehicleId?: string; limit?: number } = {}) {
  const q = param(sp, "q"), entity = param(sp, "entity"), userId = idParam(sp, "user");
  const where = and(
    opts.vehicleId ? eq(auditLogs.vehicleId, opts.vehicleId) : undefined, entity ? eq(auditLogs.entity, entity) : undefined, eqIf(auditLogs.userId, userId),
    q ? or(ilike(auditLogs.label, like(q)), ilike(auditLogs.userName, like(q))) : undefined,
  );
  const p = paging(sp, {}, [desc(auditLogs.createdAt)]);
  const [rows, [{ total }]] = await Promise.all([
    db.select().from(auditLogs).where(where).orderBy(...p.order).limit(opts.limit ?? p.limit).offset(opts.limit ? 0 : p.offset),
    db.select({ total: count() }).from(auditLogs).where(where),
  ]);
  return { rows, total, page: p.page };
}
export type ActivityRow = Awaited<ReturnType<typeof listActivity>>["rows"][number];

export async function listProviders(sp: SearchParams) {
  const q = param(sp, "q");
  const where = and(eq(providers.archived, param(sp, "archived") === "1"), q ? or(ilike(providers.name, like(q)), ilike(providers.contactPerson, like(q)), ilike(providers.address, like(q))) : undefined);
  const stats = db.select({ providerId: maintenanceRecords.providerId, jobs: count().as("jobs"), spent: sql<number>`coalesce(${sum(maintenanceRecords.totalCost)}, 0)::float8`.as("spent"),
    last: sql<string | null>`max(${maintenanceRecords.serviceDate})`.as("last") })
    .from(maintenanceRecords).where(eq(maintenanceRecords.status, "completed")).groupBy(maintenanceRecords.providerId).as("stats");
  const p = paging(sp, { name: providers.name, jobs: stats.jobs, spent: stats.spent, last: stats.last }, [asc(providers.name)]);
  const [rows, [{ total }]] = await Promise.all([
    db.select({ p: providers, jobs: stats.jobs, spent: stats.spent, last: stats.last }).from(providers).leftJoin(stats, eq(stats.providerId, providers.id))
      .where(where).orderBy(...p.order).limit(p.limit).offset(p.offset),
    db.select({ total: count() }).from(providers).where(where),
  ]);
  return { rows, total, page: p.page };
}

export async function globalSearch(user: CurrentUser, q: string) {
  const staff = can(user, "vehicles.viewAll");
  const [v, m, p] = await Promise.all([
    db.select({ id: vehicles.id, ...vehicleCols, vin: vehicles.vin, archivedAt: vehicles.archivedAt }).from(vehicles)
      .where(and(vehicleScope(user), vehicleMatches(q))).orderBy(sql`${vehicles.archivedAt} nulls first`, vehicles.registration).limit(6),
    staff ? listMaintenance({ q }) : null,
    staff ? db.select({ id: providers.id, name: providers.name, phone: providers.phone }).from(providers).where(ilike(providers.name, like(q))).limit(4) : [],
  ]);
  const invoices = staff ? await db.select({ id: expenses.id, invoice: expenses.invoiceNumber, amount: expenses.amount, date: expenses.date, description: expenses.description })
    .from(expenses).where(or(ilike(expenses.invoiceNumber, like(q)), ilike(expenses.description, like(q)))).orderBy(desc(expenses.date)).limit(4) : [];
  return { vehicles: v, maintenance: (m?.rows ?? []).slice(0, 6), providers: p, expenses: invoices };
}
