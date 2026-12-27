import type { Day } from "./dates";
import type { Locale } from "./i18n";

/**
 * Hand-rolled on purpose: browsers ship different locale data than Node (Albanian is often missing),
 * which would make server and client render different text.
 */
const MONTHS: Record<Locale, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  sq: ["Janar", "Shkurt", "Mars", "Prill", "Maj", "Qershor", "Korrik", "Gusht", "Shtator", "Tetor", "Nëntor", "Dhjetor"],
};
const SHORT: Record<Locale, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  sq: ["Jan", "Shk", "Mar", "Pri", "Maj", "Qer", "Kor", "Gus", "Sht", "Tet", "Nën", "Dhj"],
};
export const WEEKDAYS: Record<Locale, string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  sq: ["Hën", "Mar", "Mër", "Enj", "Pre", "Sht", "Die"],
};
const SYMBOLS: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF ", ALL: "ALL " };

export function createFormatter(locale: Locale, currency = "EUR", timeZone = "Europe/Tirane") {
  const [group, decimal] = locale === "sq" ? [".", ","] : [",", "."];

  const number = (n: number, decimals = 0) => {
    const [int, frac] = Math.abs(n).toFixed(decimals).split(".");
    const sign = n < 0 && Number(Math.abs(n).toFixed(decimals)) !== 0 ? "-" : "";
    return sign + int.replace(/\B(?=(\d{3})+(?!\d))/g, group) + (frac ? decimal + frac : "");
  };
  const symbol = SYMBOLS[currency] ?? currency + " ";
  const withSymbol = (n: number, text: string) =>
    locale === "sq" ? `${text} ${symbol.trim()}` : text.startsWith("-") ? `-${symbol}${text.slice(1)}` : symbol + text;
  const money = (n: number) => withSymbol(n, number(n, 2));
  const moneyShort = (n: number) => withSymbol(n, Math.abs(n) >= 10_000 ? number(n / 1000, Math.abs(n) >= 100_000 || Math.round(n / 100) % 10 === 0 ? 0 : 1) + "K" : number(n));
  const date = (d: Day | null | undefined) => {
    if (!d) return "–";
    const [y, m, day] = d.split("-").map(Number);
    return `${day} ${SHORT[locale][m - 1]} ${y}`;
  };
  const month = (ym: string) => `${MONTHS[locale][Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
  const monthShort = (ym: string) => `${SHORT[locale][Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
  const dateTime = (d: Date | string) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }).formatToParts(new Date(d)).map((x) => [x.type, x.value]),
    );
    return `${date(`${p.year}-${p.month}-${p.day}`)}, ${p.hour}:${p.minute}`;
  };
  return { number, money, moneyShort, date, month, monthShort, dateTime, km: (n: number) => `${number(n)} km`, percent: (n: number) => `${number(n, n % 1 ? 1 : 0)}%` };
}
export type Formatter = ReturnType<typeof createFormatter>;
