import { redirect } from "next/navigation";
import { PasswordForm } from "@/components/password-form";
import { getI18n, getUser } from "@/server/auth";

export default async function ChangePasswordPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/account");
  const { t } = await getI18n();
  return (
    <>
      <h1 className="text-xl font-semibold text-navy">{t("Choose your own password")}</h1>
      <p className="mt-1 mb-5 text-muted">{t("You signed in with a temporary password. Replace it to continue.")}</p>
      <PasswordForm />
    </>
  );
}
