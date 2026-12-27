import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/bits";
import { PasswordForm } from "@/components/password-form";
import { ProfileForm } from "@/components/settings-forms";
import { Card } from "@/components/ui/card";
import { LABELS } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("My account") }; }
export default async function AccountPage() {
  const user = await requireUser();
  const [{ t }, [{ emailReminders }]] = await Promise.all([getI18n(), db.select({ emailReminders: users.emailReminders }).from(users).where(eq(users.id, user.id))]);
  return (
    <><PageHeader title={t("My account")} description={`${user.email} · ${t(LABELS.role[user.role])}`} />
      <div className="grid max-w-4xl items-start gap-4 md:grid-cols-2"><Card className="p-5"><h2 className="mb-4 text-[15px] font-semibold text-navy">{t("Profile")}</h2><ProfileForm name={user.name} emailReminders={emailReminders} staff={can(user, "vehicles.viewAll")} /></Card><Card className="p-5"><h2 className="mb-4 text-[15px] font-semibold text-navy">{t("Change password")}</h2><PasswordForm /></Card></div></>
  );
}
