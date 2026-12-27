import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Toaster } from "sonner";
import "@fontsource-variable/geist";
import "./globals.css";
import { I18nProvider } from "@/components/i18n";
import { getI18n } from "@/server/auth";
import { getSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { companyName } = await getSettings();
  return { title: { default: companyName, template: `%s · ${companyName}` }, robots: { index: false, follow: false } };
}
export const viewport: Viewport = { themeColor: "#102a56", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ locale, currency, timeZone }, jar] = await Promise.all([getI18n(), cookies()]);
  const dark = jar.get("fleet_theme")?.value === "dark";
  return (
    <html lang={locale} className={dark ? "dark" : ""}>
      <body>
        <I18nProvider locale={locale} currency={currency} timeZone={timeZone}>{children}</I18nProvider>
        <Toaster position="bottom-right" theme={dark ? "dark" : "light"} richColors closeButton />
      </body>
    </html>
  );
}
