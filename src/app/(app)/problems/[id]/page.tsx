import { and, desc, eq, or } from "drizzle-orm";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Details, MaintenanceBadge, PageHeader, Plate, PriorityBadge, ProblemBadge } from "@/components/bits";
import { ReviewForm } from "@/components/problem-form";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { LABELS } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { isUuid, problemNo, recordNo } from "@/lib/utils";
import { getI18n, requireUser, vehicleScope } from "@/server/auth";
import { db } from "@/server/db";
import { documents, maintenanceRecords, problemReports, users, vehicles } from "@/server/schema";

export default async function ProblemPage({ params }: PageProps<"/problems/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const staff = can(user, "problems.review");
  const [row] = await db.select({ p: problemReports, v: vehicles, reporter: users.name }).from(problemReports).innerJoin(vehicles, eq(vehicles.id, problemReports.vehicleId)).leftJoin(users, eq(users.id, problemReports.reportedBy))
    .where(and(eq(problemReports.id, id), staff ? undefined : or(eq(problemReports.reportedBy, user.id), vehicleScope(user))));
  if (!row) notFound();
  const { p, v, reporter } = row;
  const [{ t, f }, photos, jobs] = await Promise.all([getI18n(), db.select({ fileId: documents.fileId, title: documents.title }).from(documents).where(eq(documents.problemReportId, id)), db.select().from(maintenanceRecords).where(eq(maintenanceRecords.problemReportId, id)).orderBy(desc(maintenanceRecords.createdAt))]);
  const planned = jobs.some((j) => !["cancelled"].includes(j.status));
  return (
    <>
      <PageHeader back={{ href: "/problems", label: t("Problem reports") }} title={<span className="flex flex-wrap items-center gap-3">{t(LABELS.problem[p.category])}<PriorityBadge priority={p.priority} t={t} /><ProblemBadge status={p.status} t={t} /></span>} description={problemNo(p.number)}
        actions={staff && !planned && p.status !== "dismissed" && <Button asChild><Link href={`/maintenance/new?problem=${id}`}><CalendarPlus />{t("Create maintenance job")}</Link></Button>} />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4"><Plate>{v.registration}</Plate>{staff || v.driverId === user.id ? <Link href={`/vehicles/${v.id}`} className="font-semibold hover:underline">{v.manufacturer} {v.model}</Link> : <span className="font-semibold">{v.manufacturer} {v.model}</span>}</div>
          <p className="border-b px-5 py-4 text-[15px] whitespace-pre-wrap">{p.description}</p>
          <Details className="px-5 py-4 sm:grid-cols-3" items={[[t("Reported by"), reporter], [t("Reported"), f.dateTime(p.createdAt)], [t("Mileage"), p.mileage !== null && f.km(p.mileage)]]} />
          {photos.length > 0 && <ul className="grid grid-cols-2 gap-3 border-t p-5 sm:grid-cols-3">{photos.map((x) => <li key={x.fileId}><a href={`/api/files/${x.fileId}`} target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element -- private file behind sign-in */}
            <img src={`/api/files/${x.fileId}?size=small`} alt={x.title} loading="lazy" className="aspect-4/3 w-full rounded-lg border object-cover" /></a></li>)}</ul>}
        </Card>
        <div className="grid gap-4">
          {jobs.length > 0 && <Card><CardHeader title={t("Maintenance")} /><ul className="border-t">{jobs.map((j) => { const line = <><span className="font-medium">{recordNo(j.number)}</span><span className="text-[13px] text-muted">{f.date(j.serviceDate ?? j.scheduledDate)}</span><span className="ml-auto"><MaintenanceBadge status={j.status} t={t} /></span></>; return <li key={j.id} className="border-b last:border-0">{staff ? <Link href={`/maintenance/${j.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-hover/70">{line}</Link> : <div className="flex items-center gap-3 px-5 py-3">{line}</div>}</li>; })}</ul></Card>}
          {staff ? <Card className="p-5"><h2 className="mb-3 text-[15px] font-semibold text-navy">{t("Review")}</h2>{planned ? <p className="text-muted">{t("The status follows the maintenance job and closes when it is completed.")}</p> : <ReviewForm key={p.updatedAt.toISOString()} id={id} status={p.status} priority={p.priority} note={p.resolutionNote} />}</Card>
            : p.resolutionNote && <Card className="p-5"><h2 className="mb-1 text-[15px] font-semibold text-navy">{t("Answer")}</h2><p className="whitespace-pre-wrap">{p.resolutionNote}</p></Card>}
        </div>
      </div>
    </>
  );
}
