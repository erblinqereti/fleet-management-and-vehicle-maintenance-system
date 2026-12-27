import { sq } from "./sq";

export const LOCALES = ["en", "sq"] as const;
export type Locale = (typeof LOCALES)[number];
export type T = (text: string, vars?: Record<string, string | number>) => string;

/** English text is the key. tests/unit/i18n.test.ts fails when a text has no Albanian translation. */
export function createT(locale: Locale): T {
  return (text, vars) => {
    const out = locale === "sq" ? (sq[text] ?? text) : text;
    return vars ? out.replace(/\{(\w+)\}/g, (m, k) => String(vars[k] ?? m)) : out;
  };
}
export const asLocale = (v: unknown): Locale => (v === "sq" ? "sq" : "en");
