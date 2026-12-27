"use client";

import { DatabaseBackup, Download, FlaskConical, Mail, Trash2 } from "lucide-react";
import { loadDemoData, removeDemoData, restoreDatabase, saveSettings, sendRemindersNow } from "@/actions/admin";
import { saveProfile } from "@/actions/auth";
import { ConfirmDialog, FileField } from "./dialogs";
import { ActionButton, ActionForm, FormDialog, Submit } from "./form";
import { useI18n } from "./i18n";
import { Button } from "./ui/button";
import { Card, CardHeader } from "./ui/card";
import { CheckField, Field, SelectField } from "./ui/field";

type Values = { companyName: string; currency: string; timeZone: string; warnKm: number; warnDays: number; upcomingKm: number; upcomingDays: number; mileageStaleDays: number };
export function GeneralSettings({ s, timeZones }: { s: Values; timeZones: string[] }) {
  const { t } = useI18n();
  return (
    <ActionForm action={saveSettings} className="grid max-w-3xl gap-4">
      <Card className="grid gap-4 p-5 sm:grid-cols-2"><Field name="companyName" label={t("Company name")} defaultValue={s.companyName} required className="sm:col-span-2" />
        <SelectField name="currency" label={t("Currency")} defaultValue={s.currency} options={["EUR", "USD", "GBP", "CHF", "ALL"].map((c) => ({ value: c, label: c }))} hint={t("Changes the symbol only. Amounts are not converted.")} />
        <SelectField name="timeZone" label={t("Time zone")} defaultValue={s.timeZone} options={timeZones.map((z) => ({ value: z, label: z.replace(/_/g, " ") }))} /></Card>
      <Card className="p-5"><h2 className="text-[15px] font-semibold text-navy">{t("When reminders appear")}</h2><p className="mb-4 text-[13px] text-muted">{t("A reminder becomes overdue once the date or mileage has passed.")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="warnKm" label={t("Due soon: distance left")} suffix="km" inputMode="numeric" defaultValue={s.warnKm} required /><Field name="warnDays" label={t("Due soon: days left")} suffix={t("days")} inputMode="numeric" defaultValue={s.warnDays} required />
          <Field name="upcomingKm" label={t("Upcoming: distance left")} suffix="km" inputMode="numeric" defaultValue={s.upcomingKm} required /><Field name="upcomingDays" label={t("Upcoming: days left")} suffix={t("days")} inputMode="numeric" defaultValue={s.upcomingDays} required />
          <Field name="mileageStaleDays" label={t("Mileage is outdated after")} suffix={t("days")} inputMode="numeric" defaultValue={s.mileageStaleDays} hint={t("Vehicles without a newer reading are listed under “Mileage to update”.")} required /></div></Card>
      <Submit className="justify-self-start">{t("Save settings")}</Submit>
    </ActionForm>
  );
}

export function DataSettings({ demo, email }: { demo: boolean; email: boolean }) {
  const { t } = useI18n();
  const row = "flex flex-wrap items-center justify-between gap-4 border-t px-5 py-4", text = "max-w-xl text-muted";
  return (
    <div className="grid max-w-3xl gap-4">
      <Card><CardHeader title={t("Backup and restore")} />
        <div className={row}><p className={text}>{t("One file with all records and uploaded documents. It contains personal data, so store it safely.")}</p><Button asChild><a href="/api/backup" download><Download />{t("Download backup")}</a></Button></div>
        <div className={row}><p className={text}>{t("Replaces everything in the system with the content of a backup file.")}</p>
          <FormDialog trigger={<Button variant="secondary"><DatabaseBackup />{t("Restore backup")}</Button>} title={t("Restore backup")} description={t("All current records are replaced. Changes made after the backup are lost, and everyone is signed out. Download a fresh backup first.")} action={restoreDatabase} submit={t("Replace all data")} danger><FileField label={t("Backup file (.zip)")} accept=".zip" required /><Field name="confirm" label={t("Type RESTORE to continue")} autoComplete="off" required /></FormDialog></div>
      </Card>
      <Card><CardHeader title={t("Reminder emails")} /><div className={row}><p className={text}>{email ? t("Sends today’s summary to admins and managers who turned reminder emails on in their account.") : t("Email is not set up on the server. Add the SMTP values from the README to turn it on. Reminders inside the app work without it.")}</p>{email && <ActionButton variant="secondary" action={sendRemindersNow} values={{}}><Mail />{t("Send now")}</ActionButton>}</div></Card>
      <Card><CardHeader title={t("Demo data")} />
        <div className={row}><p className={text}>{demo ? t("Removes all demo vehicles with their history, demo workshops, demo departments and demo users. Your own records stay.") : t("Loads 56 invented vehicles with two years of history to try things out. You can remove them again at any time.")}</p>
          {demo ? <ConfirmDialog trigger={<Button variant="secondary"><Trash2 />{t("Remove demo data")}</Button>} title={t("Remove demo data?")} text={t("Anything you added to a demo vehicle is removed with it.")} action={removeDemoData} values={{}} submit={t("Remove demo data")} /> : <ActionButton variant="secondary" action={loadDemoData} values={{}}><FlaskConical />{t("Load demo data")}</ActionButton>}</div></Card>
    </div>
  );
}

export function ProfileForm({ name, emailReminders, staff }: { name: string; emailReminders: boolean; staff: boolean }) {
  const { t } = useI18n();
  return <ActionForm action={saveProfile} className="grid gap-4"><Field name="name" label={t("Name")} defaultValue={name} required />{staff && <CheckField name="emailReminders" label={t("Send me reminder emails")} defaultChecked={emailReminders} />}<Submit className="justify-self-start">{t("Save")}</Submit></ActionForm>;
}
