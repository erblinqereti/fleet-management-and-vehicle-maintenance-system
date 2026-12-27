"use client";

import { changePassword } from "@/actions/auth";
import { ActionForm, Submit } from "./form";
import { useI18n } from "./i18n";
import { Field } from "./ui/field";

export function PasswordForm() {
  const { t } = useI18n();
  return (
    <ActionForm action={changePassword} className="grid gap-4">
      <Field name="current" type="password" label={t("Current password")} autoComplete="current-password" required />
      <Field name="password" type="password" label={t("New password")} hint={t("Use at least 10 characters")} autoComplete="new-password" required />
      <Field name="repeat" type="password" label={t("Repeat the new password")} autoComplete="new-password" required />
      <Submit className="justify-self-start">{t("Change password")}</Submit>
    </ActionForm>
  );
}
