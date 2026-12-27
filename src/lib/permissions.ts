import type { Role } from "./constants";

export type Permission =
  | "vehicles.viewAll" | "vehicles.manage"
  | "maintenance.manage" | "expenses.view" | "expenses.manage" | "documents.manage"
  | "problems.review" | "providers.manage" | "reports.view" | "activity.view"
  | "users.manage" | "settings.manage" | "database.manage";

const MANAGER: Permission[] = [
  "vehicles.viewAll", "vehicles.manage", "maintenance.manage", "expenses.view", "expenses.manage", "documents.manage",
  "problems.review", "providers.manage", "reports.view", "activity.view",
];
const GRANTS: Record<Role, ReadonlySet<Permission>> = {
  admin: new Set<Permission>([...MANAGER, "users.manage", "settings.manage", "database.manage"]),
  manager: new Set(MANAGER),
  /** Employees reach only their assigned vehicles and their own reports; the queries enforce that. */
  employee: new Set(),
};
export const can = (user: { role: Role }, permission: Permission) => GRANTS[user.role].has(permission);
