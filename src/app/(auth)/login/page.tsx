import { count } from "drizzle-orm";
import { redirect } from "next/navigation";
import { login, setLocale } from "@/actions/auth";
import { ActionForm, Hidden, Submit } from "@/components/form";
import { Field } from "@/components/ui/field";
import { param } from "@/lib/utils";
import { getI18n, getUser } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/schema";

export async function generateMetadata() { return { title: (await getI18n()).t("Sign in") }; }

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = param(await searchParams, "next");
  if (await getUser()) redirect("/dashboard");
  if (!(await db.select({ n: count() }).from(users))[0].n) redirect("/setup");
  const { t, locale } = await getI18n();
  return (
    <>
      <h1 className="mb-5 text-xl font-semibold text-navy">{t("Sign in")}</h1>
      <ActionForm action={login} className="grid gap-4">
        <Hidden values={{ next }} />
        <Field name="email" type="email" label={t("Email")} autoComplete="username" autoFocus required />
        <Field name="password" type="password" label={t("Password")} autoComplete="current-password" required />
        <Submit className="mt-1 w-full">{t("Sign in")}</Submit>
      </ActionForm>
      <p className="mt-5 text-[13px] text-muted">{t("Forgot your password? An admin can set a new one for you.")}</p>
      <form action={setLocale.bind(null, locale === "en" ? "sq" : "en")} className="mt-3"><button className="text-[13px] font-medium text-primary-ink hover:underline">{locale === "en" ? "Shqip" : "English"}</button></form>
    </>
  );
}
