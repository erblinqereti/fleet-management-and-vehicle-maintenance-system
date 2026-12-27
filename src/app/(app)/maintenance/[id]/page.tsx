import { eq } from "drizzle-orm";
import { Check, FileText, Pencil, Upload } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Details, MaintenanceBadge, PageHeader, Plate, ReminderBadge } from "@/components/bits";
import { AppointmentActions, DeleteMaintenance, DocumentRowMenu, UploadDialog } from "@/components/dialogs";
import { dueText } from "@/components/due";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { fileSize, isUuid, problemNo, recordNo } from "@/lib/utils";
import { getI18n, requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { loadFleetState } from "@/server/queries/fleet";
import { documents, files, maintenanceCategories, maintenanceRecords, problemReports, providers, users, vehicles } from "@/server/schema";

export default async function MaintenanceRecordPage({ params }: PageProps<"/maintenance/[id]">) {
  await requireUser("maintenance.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [row] = await db.select({ m: maintenanceRecords, v: vehicles, category: maintenanceCategories.name, p: providers, by: users.name, problem: problemReports.number }).from(maintenanceRecords)
    .innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId)).innerJoin(maintenanceCategories, eq(maintenanceCategories.id, maintenanceRecords.categoryId))
    .leftJoin(providers, eq(providers.id, maintenanceRecords.providerId)).leftJoin(users, eq(users.id, maintenanceRecords.createdBy)).leftJoin(problemReports, eq(problemReports.id, maintenanceRecords.problemReportId)).where(eq(maintenanceRecords.id, id));
  if (!row) notFound();
  const { m, v, category, p, by, problem } = row;
  const [{ t, f }, docs, state] = await Promise.all([getI18n(), db.select({ d: documents, f: files }).from(documents).innerJoin(files, eq(files.id, documents.fileId)).where(eq(documents.maintenanceId, id)), loadFleetState(eq(vehicles.id, v.id))]);
  const done = m.status === "completed", next = state.reminders.find((r) => r.categoryId === m.categoryId);
  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{t(category)}<MaintenanceBadge status={m.status} t={t} /></span>} description={recordNo(m.number)} back={{ href: "/maintenance", label: t("Maintenance") }}
        actions={<>{!done && <AppointmentActions id={id} status={m.status} date={m.scheduledDate} />}<Button asChild variant="secondary" size="icon" aria-label={t("Edit")} title={t("Edit")}><Link href={`/maintenance/${id}/edit`}><Pencil /></Link></Button><DeleteMaintenance id={id} number={recordNo(m.number)} />{!done && m.status !== "cancelled" && <Button asChild><Link href={`/maintenance/${id}/edit?complete=1`}><Check />{t("Complete")}</Link></Button>}</>} />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="grid gap-4 lg:col-span-2">
          <Card>
            <Link href={`/vehicles/${v.id}`} className="flex flex-wrap items-center gap-3 border-b px-5 py-4 hover:bg-hover/70"><Plate>{v.registration}</Plate><span className="font-semibold">{v.manufacturer} {v.model}</span><span className="ml-auto text-muted tabular-nums">{f.km(v.currentMileage)}</span></Link>
            <Details className="px-5 py-4" items={[
              ...(done ? [[t("Date of service"), f.date(m.serviceDate)], [t("Mileage at service"), m.mileage !== null && f.km(m.mileage)]] : [[t("Appointment"), m.scheduledDate && `${f.date(m.scheduledDate)}${m.scheduledTime ? `, ${m.scheduledTime}` : ""}`]]) as [string, React.ReactNode][],
              [t("Service provider"), p && <>{p.name}{p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="block font-normal text-primary-ink hover:underline">{p.phone}</a>}{p.address && <span className="block font-normal text-muted">{p.address}</span>}</>], [t("Mechanic"), m.mechanic],
              [t("Invoice no."), m.invoiceNumber], [t("Entered by"), by], ...(problem ? [[t("Problem report"), <Link key="p" href={`/problems/${m.problemReportId}`} className="text-primary-ink hover:underline">{problemNo(problem)}</Link>]] as [string, React.ReactNode][] : []),
            ]} />
            <div className="border-t px-5 py-4"><p className="text-[13px] text-muted">{done ? t("Work performed") : t("Work to do")}</p><p className="whitespace-pre-wrap">{m.description || "–"}</p>{m.notes && <><p className="mt-3 text-[13px] text-muted">{t("Notes")}</p><p className="whitespace-pre-wrap">{m.notes}</p></>}</div>
          </Card>
          <Card>
            <CardHeader title={t("Attachments")} action={<UploadDialog vehicleId={v.id} maintenanceId={id} type="invoice" trigger={<Button size="sm" variant="secondary"><Upload />{t("Upload")}</Button>} />} />
            {!docs.length ? <p className="border-t px-5 py-5 text-muted">{t("No invoice or receipt attached.")}</p> : <ul className="border-t">{docs.map(({ d, f: file }) => <li key={d.id} className="flex items-center gap-3 border-b px-5 py-2.5 last:border-0"><FileText className="size-5 text-primary-ink" aria-hidden /><a href={`/api/files/${file.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 hover:underline"><span className="block truncate font-medium">{d.title}</span><span className="text-[13px] text-muted">{fileSize(file.size)}</span></a><DocumentRowMenu doc={{ id: d.id, type: d.type, title: d.title, expiresAt: d.expiresAt, notes: d.notes, fileId: d.fileId }} /></li>)}</ul>}
          </Card>
        </div>
        <div className="grid gap-4">
          {done && <Card><CardHeader title={t("Cost")} /><dl className="grid gap-2 border-t px-5 py-4 tabular-nums">{([[t("Parts"), m.partsCost], [t("Labor"), m.laborCost], [t("Other"), m.totalCost - m.partsCost - m.laborCost]] as const).map(([l, n]) => <div key={l} className="flex justify-between text-muted"><dt>{l}</dt><dd>{f.money(n)}</dd></div>)}<div className="flex justify-between border-t pt-2 text-lg font-semibold text-navy"><dt>{t("Total")}</dt><dd>{f.money(m.totalCost)}</dd></div></dl></Card>}
          <Card className="p-5"><h2 className="mb-2 text-[15px] font-semibold text-navy">{t("Next service")}</h2>
            {next ? <><ReminderBadge state={next.state} t={t} /><p className="mt-2 font-medium">{[next.dueMileage !== null && f.km(next.dueMileage), next.dueDate && f.date(next.dueDate)].filter(Boolean).join(` ${t("or")} `)}</p><p className="text-[13px] text-muted">{dueText(next, t, f)}</p></> : <p className="text-muted">{done ? t("No interval is set for this service.") : t("Calculated when a service is completed.")}</p>}
            <Link href={`/vehicles/${v.id}?tab=upcoming`} className="mt-3 inline-block text-[13px] font-medium text-primary-ink hover:underline">{t("All intervals of this vehicle")}</Link></Card>
        </div>
      </div>
    </>
  );
}
