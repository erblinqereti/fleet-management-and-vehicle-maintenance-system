"use client";

import {
  Bell, Building2, CalendarDays, Car, ChartNoAxesCombined, FileText, History, LayoutDashboard, LogOut, Menu as MenuIcon, Moon, Search, Settings, Sun, TriangleAlert, UserRound,
  Users, Wallet, Wrench, X, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { logout, setLocale, setTheme } from "@/actions/auth";
import { LABELS, type Role } from "@/lib/constants";
import { can, type Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useI18n } from "./i18n";
import { SearchDialog } from "./search";
import { Button } from "./ui/button";
import { Menu, MenuItem, MenuLabel, MenuLine } from "./ui/menu";

type Item = { href: string; label: string; icon: LucideIcon; permission?: Permission; badge?: "overdue" | "problems" };
const NAV: { title?: string; items: Item[] }[] = [
  { items: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }, { href: "/vehicles", label: "Vehicles", icon: Car },
    { href: "/maintenance", label: "Maintenance", icon: Wrench, permission: "maintenance.manage" }, { href: "/reminders", label: "Reminders", icon: Bell, badge: "overdue" },
    { href: "/calendar", label: "Calendar", icon: CalendarDays, permission: "maintenance.manage" }, { href: "/problems", label: "Problem reports", icon: TriangleAlert, badge: "problems" },
  ] },
  { title: "Finance and records", items: [
    { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses.view" }, { href: "/documents", label: "Documents", icon: FileText, permission: "documents.manage" },
    { href: "/reports", label: "Reports", icon: ChartNoAxesCombined, permission: "reports.view" }, { href: "/providers", label: "Service providers", icon: Building2, permission: "providers.manage" },
  ] },
  { title: "Administration", items: [
    { href: "/users", label: "Users", icon: Users, permission: "users.manage" }, { href: "/activity", label: "Activity log", icon: History, permission: "activity.view" },
    { href: "/settings", label: "Settings", icon: Settings, permission: "settings.manage" },
  ] },
];

export function Shell({ user, companyName, dark, badges, hasDemo, children }: {
  user: { name: string; email: string; role: Role }; companyName: string; dark: boolean; badges: { overdue: number; problems: number }; hasDemo: boolean; children: React.ReactNode;
}) {
  const { t, locale } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [, start] = useTransition();
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) { setSeen(pathname); setDrawer(false); }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((s) => !s); } };
    // Colleagues change data too: refresh when the window comes back, and every minute while it is visible.
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); window.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);

  const nav = (
    <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label={t("Main navigation")}>
      {NAV.map((group, i) => {
        const items = group.items.filter((x) => !x.permission || can(user, x.permission));
        return items.length ? (
          <div key={i} className="mb-5">
            {group.title && <p className="px-3 pb-1.5 text-[12px] text-side-ink/70">{t(group.title)}</p>}
            <ul className="grid gap-0.5">
              {items.map(({ href, label, icon: Icon, badge }) => {
                const active = pathname === href || pathname.startsWith(href + "/");
                const n = badge ? badges[badge] : 0;
                return (
                  <li key={href}>
                    <Link href={href} aria-current={active ? "page" : undefined}
                      className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium transition-colors md:py-2", active ? "bg-white/12 text-white" : "text-side-ink hover:bg-white/7 hover:text-white")}>
                      <Icon className="size-[18px]" aria-hidden />{t(label)}
                      {n > 0 && <span className="ml-auto min-w-5 rounded-md bg-bad px-1.5 text-center text-[12px] leading-5 text-white tabular-nums">{n}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null;
      })}
    </nav>
  );
  const brand = (
    <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 text-[15px] font-semibold text-white">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#155eef]"><Car className="size-[18px]" aria-hidden /></span>
      <span className="truncate">{companyName}</span>
    </Link>
  );

  return (
    <div className="min-h-dvh lg:pl-60 print:pl-0">
      <a href="#content" className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">{t("Skip to content")}</a>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-side lg:flex"><div className="flex h-16 items-center px-5">{brand}</div>{nav}</aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={t("Main navigation")}>
          <button type="button" className="absolute inset-0 animate-fade bg-[#0a1836]/50" aria-label={t("Close")} onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-side shadow-pop">
            <div className="flex h-16 items-center justify-between gap-2 px-5">{brand}<button type="button" onClick={() => setDrawer(false)} aria-label={t("Close")} className="rounded-lg p-2 text-side-ink"><X className="size-5" /></button></div>
            {nav}
          </div>
        </div>
      )}

      <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-card px-4 md:px-6">
        <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setDrawer(true)} aria-label={t("Open menu")}><MenuIcon className="size-5!" /></Button>
        <button type="button" onClick={() => setSearch(true)} className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border bg-bg px-3 text-muted transition-colors hover:border-line-strong md:h-9 md:max-w-md">
          <Search className="size-4 shrink-0" aria-hidden /><span className="truncate">{can(user, "vehicles.viewAll") ? t("Search vehicles, records, invoices…") : t("Search my vehicles…")}</span>
          <kbd className="ml-auto hidden rounded border bg-card px-1.5 font-sans text-[12px] md:block">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => start(() => setTheme(dark ? "light" : "dark"))} aria-label={dark ? t("Use light mode") : t("Use dark mode")}>{dark ? <Sun /> : <Moon />}</Button>
          <Button variant="ghost" className="px-2.5 md:px-2.5" onClick={() => start(() => setLocale(locale === "en" ? "sq" : "en"))} aria-label={locale === "en" ? "Shqip" : "English"} title={locale === "en" ? "Shqip" : "English"}>{locale === "en" ? "SQ" : "EN"}</Button>
          <Menu trigger={
            <button type="button" className="flex items-center gap-2.5 rounded-lg p-1.5 hover:bg-hover" aria-label={t("Account menu")}>
              <span className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary-ink">{user.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("")}</span>
              <span className="hidden text-left leading-tight md:block"><span className="block font-medium">{user.name}</span><span className="block text-[12px] text-muted">{t(LABELS.role[user.role])}</span></span>
            </button>}>
            <MenuLabel>{user.email}</MenuLabel>
            <MenuItem asChild><Link href="/account"><UserRound />{t("My account")}</Link></MenuItem>
            <MenuLine />
            <MenuItem onSelect={() => start(() => logout())}><LogOut />{t("Sign out")}</MenuItem>
          </Menu>
        </div>
      </header>
      {hasDemo && (
        <div className="no-print border-b bg-warn-soft px-4 py-2 text-[13px] text-warn-ink md:px-6">
          <strong className="font-semibold">{t("Demo data is loaded.")}</strong> {t("Totals include invented vehicles and costs.")}
          {can(user, "database.manage") && <> <Link href="/settings?tab=data" className="font-medium underline">{t("Remove it in the settings")}</Link></>}
        </div>
      )}
      <main id="content" className="mx-auto max-w-[1440px] p-4 md:p-6 print:max-w-none print:p-0">{children}</main>
      <SearchDialog open={search} onOpenChange={setSearch} />
    </div>
  );
}
