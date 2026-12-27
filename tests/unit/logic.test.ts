import { describe, expect, test } from "vitest";
import { addMonths, daysBetween, endOfMonth, isDay, lastMonths, startOfWeek, todayIn } from "@/lib/dates";
import { createFormatter } from "@/lib/format";
import { healthScore } from "@/lib/health";
import { can } from "@/lib/permissions";
import { dateState, serviceDue, type Thresholds } from "@/lib/reminders";
import { maintenanceSchema, parseAmount, parseDecimal, vehicleSchema } from "@/lib/schemas";
import { registrationKey } from "@/lib/utils";

const thresholds: Thresholds = { warnKm: 500, warnDays: 30, upcomingKm: 2000, upcomingDays: 60, mileageStaleDays: 45 };
const today = "2026-06-15";

describe("reminders", () => {
  const due = (over: Partial<Parameters<typeof serviceDue>[0]> = {}) => serviceDue({
    last: { date: "2026-01-10", mileage: 100_000, nextDate: null, nextMileage: null }, intervalKm: 10_000, intervalMonths: 12,
    currentMileage: 104_000, mileageDate: today, today, thresholds, ...over,
  });
  test("counts distance and time from the last service", () => {
    expect(due()).toMatchObject({ state: "ok", dueMileage: 110_000, dueDate: "2027-01-10", kmLeft: 6000, mileageOutdated: false });
  });
  test.each([[108_000, "upcoming"], [109_500, "due_soon"], [110_000, "due_soon"], [110_001, "overdue"]])("at %i km the state is %s", (km, state) => {
    expect(due({ currentMileage: km })!.state).toBe(state);
  });
  test("the earlier of distance and time wins", () => {
    expect(due({ intervalMonths: 5 })!.state).toBe("overdue");
  });
  test("an outdated reading is flagged and never makes a service overdue", () => {
    expect(due({ mileageDate: "2026-01-10" })).toMatchObject({ state: "ok", mileageOutdated: true });
  });
  test("a recorded reading past the limit is overdue even when it is old", () => {
    expect(due({ mileageDate: "2026-01-10", currentMileage: 111_000 })).toMatchObject({ state: "overdue", mileageOutdated: false });
  });
  test("values from the workshop replace the interval", () => {
    expect(due({ last: { date: "2026-01-10", mileage: 100_000, nextDate: "2026-06-20", nextMileage: 130_000 } })).toMatchObject({ state: "due_soon", dueMileage: 130_000, dueDate: "2026-06-20" });
  });
  test("no interval means no reminder", () => {
    expect(due({ intervalKm: null, intervalMonths: null })).toBeNull();
  });
  test("documents are valid on their last day", () => {
    expect([dateState("2026-06-14", today, thresholds), dateState(today, today, thresholds), dateState("2026-08-01", today, thresholds), dateState("2027-01-01", today, thresholds)])
      .toEqual(["overdue", "due_soon", "upcoming", "ok"]);
  });
});

describe("dates", () => {
  test("month ends stay in the month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-02-29", 12)).toBe("2025-02-28");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
  });
  test("daylight saving does not shift days", () => expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2));
  test("weeks start on Monday", () => expect(startOfWeek("2026-06-14")).toBe("2026-06-08"));
  test("rejects dates that do not exist", () => expect(["2026-02-30", "2026-13-01", "x", null].map(isDay)).toEqual([false, false, false, false]));
  test("months cross the year", () => expect(lastMonths("2026-01-15", 3)).toEqual(["2025-11", "2025-12", "2026-01"]));
  test("today follows the time zone", () => {
    const late = new Date("2026-06-15T22:30:00Z");
    expect([todayIn("Europe/Tirane", late), todayIn("UTC", late)]).toEqual(["2026-06-16", "2026-06-15"]);
  });
});

describe("numbers", () => {
  test.each([["1234.5", 1234.5], ["1.234,50", 1234.5], ["1,234.50", 1234.5], ["12,5", 12.5], ["1.234", 1234], ["1.234.567", 1234567], ["0,125", 0.125], ["€ 85", 85], ["", undefined]])("amount %s", (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });
  test("text is not an amount", () => expect(parseAmount("abc")).toBeNaN());
  test("liters keep three decimals", () => expect(parseDecimal("45.123")).toBe(45.123));
  test("formats per language", () => {
    expect(createFormatter("en").money(-1234.5)).toBe("-€1,234.50");
    expect(createFormatter("sq").money(1234.5)).toBe("1.234,50 €");
    expect(createFormatter("en").money(-0.001)).toBe("€0.00");
  });
});

describe("validation", () => {
  const id = "3f0c1f0e-3d0a-4f39-9a55-2f5b8c3f7a11";
  const job = { vehicleId: id, categoryId: id, status: "completed", serviceDate: today, mileage: "104.000", partsCost: "80", laborCost: "40,50" };
  const errors = (v: object) => { const r = maintenanceSchema.safeParse(v); return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message])); };
  test("adds parts and labor, reads grouped mileage", () => expect(maintenanceSchema.parse(job)).toMatchObject({ totalCost: 120.5, mileage: 104_000 }));
  test("completed services need a date and mileage", () => expect(errors({ ...job, serviceDate: "", mileage: "" })).toEqual({ serviceDate: "Required", mileage: "Required" }));
  test("appointments need only a date", () => expect(errors({ vehicleId: id, categoryId: id, status: "scheduled" })).toEqual({ scheduledDate: "Required" }));
  test("the total covers parts and labor", () => expect(errors({ ...job, totalCost: "100" })).toHaveProperty("totalCost"));
  test("the next service comes later", () => expect(Object.keys(errors({ ...job, nextServiceDate: today, nextServiceMileage: "104000" }))).toEqual(["nextServiceDate", "nextServiceMileage"]));
  test("VIN is normalized", () => {
    expect(vehicleSchema.parse({ manufacturer: "VW", model: "Golf", registration: "01-123-AB", vin: " wvw zzz1 ", category: "car", fuelType: "diesel", status: "operational" }).vin).toBe("WVWZZZ1");
  });
  test("plates are compared without spaces and dashes", () => expect(registrationKey("01-123-ab")).toBe(registrationKey("01 123 AB")));
});

test("health score lists every deduction", () => {
  const clean = { overdueServices: 0, dueSoonServices: 0, expiredDocuments: 0, openProblems: [], repairsLast12Months: 2, mileageOutdated: false };
  expect(healthScore(clean)).toEqual({ score: 100, grade: "good", factors: [] });
  const bad = healthScore({ ...clean, overdueServices: 1, expiredDocuments: 1, openProblems: ["critical"], mileageOutdated: true });
  expect(bad.score).toBe(100 - bad.factors.reduce((s, f) => s + f.points, 0));
  expect(bad).toMatchObject({ score: 30, grade: "poor" });
  expect(healthScore({ ...clean, overdueServices: 99, expiredDocuments: 99, openProblems: Array(9).fill("critical") }).score).toBe(0);
});

test("roles", () => {
  expect(can({ role: "employee" }, "maintenance.manage")).toBe(false);
  expect(can({ role: "manager" }, "expenses.manage")).toBe(true);
  expect(can({ role: "manager" }, "users.manage")).toBe(false);
  expect(can({ role: "admin" }, "database.manage")).toBe(true);
});
