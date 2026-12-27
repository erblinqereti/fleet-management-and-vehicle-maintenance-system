import { count, eq } from "drizzle-orm";
import { Users } from "lucide-react";
import { DeleteUser, UserDialog } from "@/components/admin-dialogs";
import { Badge, EmptyState, PageHeader } from "@/components/bits";
import { DataTable } from "@/components/table";
import { Card } from "@/components/ui/card";
import { LABELS } from "@/lib/constants";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { users, vehicles } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("Users") }; }
export default async function UsersPage() {
  const me = await requireUser("users.manage");
  const [{ t, f }, rows] = await Promise.all([getI18n(), db.select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active, emailReminders: users.emailReminders, isDemo: users.isDemo, lastLoginAt: users.lastLoginAt, vehicles: count(vehicles.id) }).from(users).leftJoin(vehicles, eq(vehicles.driverId, users.id)).groupBy(users.id).orderBy(users.name)]);
  return (
    <>
      <PageHeader title={t("Users")} description={t("Who can sign in and what they may do")} actions={<UserDialog />} />
      <Card className="overflow-hidden"><DataTable t={t} rows={rows} rowKey={(u) => u.id} empty={<EmptyState icon={Users} title={t("No users")} />} columns={[
        { key: "name", header: t("Name"), cell: (u) => <><span className="font-medium">{u.name}</span>{u.id === me.id && <span className="text-muted"> ({t("you")})</span>}{u.isDemo && <Badge tone="warn" className="ml-2">Demo</Badge>}<span className="block text-[13px] text-muted">{u.email}</span></> },
        { key: "role", header: t("Role"), cell: (u) => <Badge tone={u.role === "admin" ? "info" : "neutral"}>{t(LABELS.role[u.role])}</Badge> }, { key: "active", header: t("Access"), hide: "sm", cell: (u) => <Badge tone={u.active ? "good" : "neutral"}>{u.active ? t("Can sign in") : t("Blocked")}</Badge> },
        { key: "vehicles", header: t("Vehicles"), right: true, hide: "md", cell: (u) => u.vehicles }, { key: "login", header: t("Last sign-in"), hide: "md", cell: (u) => (u.lastLoginAt ? f.dateTime(u.lastLoginAt) : t("Never")) },
        { key: "menu", header: "", className: "w-24", cell: (u) => <div className="flex justify-end"><UserDialog user={{ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, emailReminders: u.emailReminders }} self={u.id === me.id} />{u.id !== me.id && <DeleteUser id={u.id} name={u.name} />}</div> }]} /></Card>
    </>
  );
}
