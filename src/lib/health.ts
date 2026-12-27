import type { Priority } from "./constants";

export type HealthInput = {
  overdueServices: number;
  dueSoonServices: number;
  expiredDocuments: number;
  openProblems: Priority[];
  repairsLast12Months: number;
  mileageOutdated: boolean;
};
export type HealthFactor = { label: string; count: number; points: number };
export type Health = { score: number; grade: "good" | "fair" | "poor"; factors: HealthFactor[] };

const PROBLEM_POINTS: Record<Priority, number> = { critical: 30, high: 15, medium: 7, low: 3 };

/** Starts at 100 and subtracts for recorded facts only. Every deduction is listed, so the score can be explained. */
export function healthScore(i: HealthInput): Health {
  const extraRepairs = Math.max(0, i.repairsLast12Months - 2);
  const factors: HealthFactor[] = [
    { label: "Overdue services", count: i.overdueServices, points: Math.min(45, i.overdueServices * 15) },
    { label: "Services due soon", count: i.dueSoonServices, points: Math.min(12, i.dueSoonServices * 4) },
    { label: "Expired documents", count: i.expiredDocuments, points: Math.min(40, i.expiredDocuments * 20) },
    { label: "Open problem reports", count: i.openProblems.length, points: Math.min(50, i.openProblems.reduce((s, p) => s + PROBLEM_POINTS[p], 0)) },
    { label: "Repairs in the last 12 months", count: i.repairsLast12Months, points: Math.min(15, extraRepairs * 5) },
    { label: "Outdated mileage", count: i.mileageOutdated ? 1 : 0, points: i.mileageOutdated ? 5 : 0 },
  ].filter((f) => f.points > 0);
  const score = Math.max(0, 100 - factors.reduce((s, f) => s + f.points, 0));
  return { score, grade: score >= 80 ? "good" : score >= 55 ? "fair" : "poor", factors };
}
