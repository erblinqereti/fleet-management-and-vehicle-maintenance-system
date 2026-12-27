import { count } from "drizzle-orm";
import { redirect } from "next/navigation";
import { setup } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/form";
import { Field } from "@/components/ui/field";
import { getI18n } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("Set up the system") }; }

export default async function SetupPage() {
  const { t } = await getI18n();
  if ((await db.select({ n: count() }).from(users))[0].n) redirect("/login");
  return (
    <>
      <h1 className="text-xl font-semibold text-navy">{t("Set up the system")}</h1>
      <p className="mt-1 mb-5 text-muted">{t("Create the first admin account. You can add colleagues afterwards.")}</p>
      <ActionForm action={setup} className="grid gap-4">
        <Field name="companyName" label={t("Company name")} autoFocus required />
        <Field name="name" label={t("Your name")} autoComplete="name" required />
        <Field name="email" type="email" label={t("Email")} autoComplete="username" required />
        <Field name="password" type="password" label={t("Password")} hint={t("Use at least 10 characters")} autoComplete="new-password" required />
        <Submit className="mt-1 w-full">{t("Create account")}</Submit>
      </ActionForm>
    </>
  );
}
