import { eq } from "drizzle-orm";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { submitMileage } from "@/actions/vehicles";
import { LinkTabs, Plate } from "@/components/bits";
import { ActionForm, Submit } from "@/components/form";
import { MileageFields } from "@/components/mileage-dialog";
import { ProblemForm } from "@/components/problem-form";
import { Card } from "@/components/ui/card";
import { can } from "@/lib/permissions";
import { isUuid, param } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { vehicles } from "@/server/schema";
import { getSettings, getToday } from "@/server/settings";

/** Where the QR label in a vehicle leads. Needs a login; the token gives access to these two forms only. */
export default async function QrLandingPage({ params, searchParams }: PageProps<"/q/[token]">) {
  const { token } = await params;
  const user = await requireUser(undefined, `/q/${token}`);
  if (!isUuid(token)) notFound();
  const [v] = await db.select().from(vehicles).where(eq(vehicles.qrToken, token));
  if (!v || v.archivedAt) notFound();
  const [{ t, f }, today, settings, sp] = await Promise.all([getI18n(), getToday(), getSettings(), searchParams]);
  const problem = param(sp, "tab") === "problem", full = can(user, "vehicles.viewAll") || v.driverId === user.id;
  return (
    <main className="mx-auto max-w-lg p-4 pb-12">
      <p className="mb-4 text-[13px] text-muted">{settings.companyName} · {user.name}</p>
      <Plate size="lg">{v.registration}</Plate>
      <h1 className="mt-2 text-xl font-semibold text-navy">{v.manufacturer} {v.model}</h1>
      <p className="mb-4 text-muted">{f.km(v.currentMileage)} · {f.date(v.mileageDate)}</p>
      <LinkTabs active={problem ? "problem" : "mileage"} tabs={[{ id: "mileage", label: t("Update mileage"), href: `/q/${token}` }, { id: "problem", label: t("Report a problem"), href: `/q/${token}?tab=problem` }]} />
      <Card className="p-5">
        {problem ? <ProblemForm fixed={{ id: v.id, mileage: v.currentMileage }} qrToken={token} /> : <ActionForm key={v.currentMileage} action={submitMileage} className="grid gap-4"><MileageFields vehicleId={v.id} current={v.currentMileage} today={today} qrToken={token} /><Submit size="lg">{t("Save mileage")}</Submit></ActionForm>}
      </Card>
      <Link href={full ? `/vehicles/${v.id}` : "/dashboard"} className="mt-5 flex items-center gap-1.5 font-medium text-primary-ink">{full ? t("Open vehicle profile") : t("Go to the dashboard")}<ArrowRight className="size-4" /></Link>
    </main>
  );
}
