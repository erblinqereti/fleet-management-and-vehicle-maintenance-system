import { and, count, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { Shell } from "@/components/shell";
import { OPEN_PROBLEM_STATUSES } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { requireUser, vehicleScope } from "@/server/auth";
import { db } from "@/server/db";
import { getFleetState, loadFleetState } from "@/server/queries/fleet";
import { problemReports, vehicles } from "@/server/schema";
import { getSettings } from "@/server/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const staff = can(user, "vehicles.viewAll");
  const [settings, state, jar, demo, [{ problems }]] = await Promise.all([
    getSettings(), staff ? getFleetState() : loadFleetState(vehicleScope(user)), cookies(),
    db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.isDemo, true)).limit(1),
    db.select({ problems: count() }).from(problemReports).where(and(inArray(problemReports.status, [...OPEN_PROBLEM_STATUSES]), staff ? undefined : eq(problemReports.reportedBy, user.id))),
  ]);
  return (
    <Shell user={{ name: user.name, email: user.email, role: user.role }} companyName={settings.companyName} dark={jar.get("fleet_theme")?.value === "dark"}
      badges={{ overdue: state.reminders.filter((r) => r.state === "overdue").length, problems }} hasDemo={demo.length > 0}>
      {children}
    </Shell>
  );
}
