"use client";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/i18n";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-xl font-semibold text-navy">{t("This page could not be loaded")}</h1>
      <p className="mt-2 mb-5 text-muted">{t("Your data is safe. Try again, and tell an admin if it keeps happening.")}</p>
      <Button onClick={reset}>{t("Try again")}</Button>
    </div>
  );
}
