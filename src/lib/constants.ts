export const ROLES = ["admin", "manager", "employee"] as const;
export const FUEL_TYPES = ["diesel", "petrol", "hybrid", "electric"] as const;
export const TRANSMISSIONS = ["manual", "automatic"] as const;
export const VEHICLE_CATEGORIES = ["car", "suv", "van", "pickup", "truck", "bus", "motorcycle", "machinery", "other"] as const;
export const VEHICLE_STATUSES = ["operational", "in_maintenance", "out_of_service"] as const;
export const MAINTENANCE_STATUSES = ["scheduled", "in_progress", "postponed", "completed", "cancelled"] as const;
export const MILEAGE_SOURCES = ["initial", "manual", "qr", "maintenance", "problem", "import"] as const;
export const EXPENSE_CATEGORIES = [
  "maintenance", "parts", "labor", "tires", "fuel", "insurance", "registration", "inspection", "other",
] as const;
export const DOCUMENT_TYPES = ["registration", "insurance", "inspection", "invoice", "receipt", "purchase", "photo", "other"] as const;
export const PROBLEM_CATEGORIES = ["warning_light", "noise", "tires", "brakes", "transmission", "accident", "other"] as const;
export const PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const PROBLEM_STATUSES = ["open", "in_review", "converted", "resolved", "dismissed"] as const;

export type Role = (typeof ROLES)[number];
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];
export type MileageSource = (typeof MILEAGE_SOURCES)[number];

/** Ledger categories that count as "maintenance" on the dashboard and in averages. */
export const MAINTENANCE_COST_CATEGORIES = ["maintenance", "parts", "labor", "tires"] as const;
/** Appointments that still need something done. */
export const OPEN_MAINTENANCE_STATUSES = ["scheduled", "in_progress", "postponed"] as const;
export const OPEN_PROBLEM_STATUSES = ["open", "in_review"] as const;

export const LABELS = {
  role: { admin: "Admin", manager: "Manager", employee: "Employee" },
  fuel: { diesel: "Diesel", petrol: "Petrol", hybrid: "Hybrid", electric: "Electric" },
  transmission: { manual: "Manual", automatic: "Automatic" },
  vehicleCategory: {
    car: "Car", suv: "SUV", van: "Van", pickup: "Pickup", truck: "Truck", bus: "Bus", motorcycle: "Motorcycle",
    machinery: "Machinery", other: "Other",
  },
  vehicleStatus: { operational: "Operational", in_maintenance: "In maintenance", out_of_service: "Out of service" },
  maintenanceStatus: {
    scheduled: "Scheduled", in_progress: "In progress", postponed: "Postponed", completed: "Completed", cancelled: "Cancelled",
  },
  mileageSource: {
    initial: "Starting value", manual: "Manual entry", qr: "QR scan", maintenance: "Maintenance", problem: "Problem report", import: "Import",
  },
  expense: {
    maintenance: "Maintenance (other)", parts: "Spare parts", labor: "Labor", tires: "Tires", fuel: "Fuel", insurance: "Insurance",
    registration: "Registration", inspection: "Technical inspection", other: "Other",
  },
  document: {
    registration: "Registration document", insurance: "Insurance policy", inspection: "Inspection certificate", invoice: "Service invoice",
    receipt: "Repair receipt", purchase: "Purchase document", photo: "Photo", other: "Other",
  },
  problem: {
    warning_light: "Engine warning light", noise: "Unusual noise", tires: "Tire problem", brakes: "Brake problem",
    transmission: "Transmission issue", accident: "Accident damage", other: "Other mechanical problem",
  },
  priority: { low: "Low", medium: "Medium", high: "High", critical: "Critical" },
  problemStatus: {
    open: "Open", in_review: "In review", converted: "Maintenance planned", resolved: "Resolved", dismissed: "Dismissed",
  },
  reminder: { ok: "On track", upcoming: "Upcoming", due_soon: "Due soon", overdue: "Overdue" },
  audit: {
    create: "created", update: "updated", delete: "deleted", archive: "archived", restore: "restored", complete: "completed",
    status: "changed the status of", login: "signed in", import: "imported", mileage: "updated the mileage of", convert: "converted",
    upload: "uploaded", backup: "downloaded a backup of", restore_backup: "restored a backup of", password: "changed the password of",
  },
  entity: {
    vehicle: "vehicle", maintenance: "maintenance record", expense: "expense", document: "document", problem: "problem report",
    provider: "service provider", user: "user", department: "department", category: "maintenance category", interval: "service interval",
    settings: "settings", database: "database", mileage: "mileage entry", session: "",
  },
} as const;

export type AuditAction = keyof typeof LABELS.audit;
export type AuditEntity = keyof typeof LABELS.entity;
