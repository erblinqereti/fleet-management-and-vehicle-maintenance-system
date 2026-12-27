"use client";

import { CircleCheck, Download, OctagonAlert } from "lucide-react";
import { useRef, useState } from "react";
import { importVehicles } from "@/actions/admin";
import { FileField } from "./dialogs";
import { ActionForm, useAction } from "./form";
import { useI18n } from "./i18n";
import { Button } from "./ui/button";
import { Card, CardHeader } from "./ui/card";

type Row = { line: number; registration: string; vehicle: string; errors: { field: string; message: string }[] };

export function ImportForm() {
  const { t } = useI18n();
  const file = useRef<File | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const commit = useAction(importVehicles);
  const good = rows?.filter((r) => !r.errors.length).length ?? 0, bad = (rows?.length ?? 0) - good;
  return (
    <div className="grid gap-4">
      <Card className="p-5">
        <ol className="grid gap-6 md:grid-cols-2">
          <li><p className="font-semibold text-navy">{t("1. Fill in the template")}</p><p className="mt-1 mb-3 text-muted">{t("One row per vehicle. The second sheet shows an example.")}</p><Button asChild variant="secondary"><a href="/api/import-template" download><Download />{t("Download template")}</a></Button></li>
          <li><p className="mb-3 font-semibold text-navy">{t("2. Upload and check")}</p>
            <ActionForm action={(form) => { file.current = form.get("file") as File; return importVehicles(form); }} onDone={(r) => setRows(r.data as Row[])}>
              <FileField label={t("Excel file (.xlsx)")} accept=".xlsx" required /><Button type="submit" variant="secondary" className="mt-3">{t("Check file")}</Button>
            </ActionForm></li>
        </ol>
      </Card>
      {rows && (
        <Card className="overflow-hidden">
          <CardHeader title={t("3. Import")} description={bad ? t("{good} ready, {bad} with problems. Rows with problems are skipped.", { good, bad }) : t("All {good} vehicles are ready.", { good })}
            action={<Button disabled={!good || commit.pending} onClick={() => { const f = new FormData(); f.set("file", file.current!); f.set("commit", "1"); commit.run(f); }}>{t("Import {n} vehicles", { n: good })}</Button>} />
          <ul className="max-h-[28rem] overflow-y-auto border-t">
            {[...rows].sort((a, b) => b.errors.length - a.errors.length).map((r) => (
              <li key={r.line} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b px-5 py-2 last:border-0">
                {r.errors.length ? <OctagonAlert className="mt-0.5 size-4 text-bad-ink" aria-label={t("Problem")} /> : <CircleCheck className="mt-0.5 size-4 text-good-ink" aria-label={t("Ready")} />}
                <span className="w-16 text-muted">{t("Row {n}", { n: r.line })}</span><span className="font-medium">{r.registration || "–"}</span><span>{r.vehicle}</span>
                {r.errors.length > 0 && <span className="w-full pl-7 text-[13px] text-bad-ink">{r.errors.map((e) => `${t(e.field)}: ${t(e.message)}`).join(" · ")}</span>}
              </li>))}
          </ul>
        </Card>)}
    </div>
  );
}
