import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/server/auth";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-xl font-semibold text-navy">{t("Page not found")}</h1>
      <p className="mt-2 mb-5 text-muted">{t("It may have been deleted, or your role does not include it.")}</p>
      <Button asChild><Link href="/dashboard">{t("Go to the dashboard")}</Link></Button>
    </div>
  );
}
