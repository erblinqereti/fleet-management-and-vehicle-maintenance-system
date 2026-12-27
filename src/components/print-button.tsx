"use client";

import { Printer } from "lucide-react";
import { useI18n } from "./i18n";
import { Button } from "./ui/button";

export function PrintButton() {
  const { t } = useI18n();
  return <Button onClick={() => window.print()}><Printer />{t("Print")}</Button>;
}
