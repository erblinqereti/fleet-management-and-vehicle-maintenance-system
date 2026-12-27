"use client";

import { createContext, useContext, useMemo } from "react";
import { createFormatter, type Formatter } from "@/lib/format";
import { createT, type Locale, type T } from "@/lib/i18n";

const Context = createContext<{ locale: Locale; t: T; f: Formatter } | null>(null);

export function I18nProvider({ locale, currency, timeZone, children }: { locale: Locale; currency: string; timeZone: string; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: createT(locale), f: createFormatter(locale, currency, timeZone) }), [locale, currency, timeZone]);
  return <Context value={value}>{children}</Context>;
}
export function useI18n() {
  const v = useContext(Context);
  if (!v) throw new Error("useI18n needs I18nProvider");
  return v;
}
