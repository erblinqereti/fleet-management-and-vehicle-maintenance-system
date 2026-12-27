import path from "node:path";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { Formatter } from "../lib/format";
import type { T } from "../lib/i18n";
import { columnTotals, formatCell, type Report } from "./reports";

type Ctx = { t: T; f: Formatter; companyName: string; currency: string };

/** Spreadsheet programs run cells that start with these signs as formulas. */
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

export function toCsv(r: Report): Buffer {
  const cell = (v: unknown) => {
    const s = typeof v === "number" ? String(Math.round(v * 100) / 100) : safe(String(v ?? ""));
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [r.columns.map((c) => cell(c.label)), ...r.rows.map((row) => r.columns.map((c) => cell(row[c.key])))];
  return Buffer.from("\ufeff" + lines.map((l) => l.join(",")).join("\r\n"), "utf8"); // the BOM makes Excel read ë and ç correctly
}

export async function toXlsx(r: Report, ctx: Ctx): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = ctx.companyName;
  const ws = wb.addWorksheet(r.title.replace(/[\\/*?:[\]]/g, " ").slice(0, 31), { views: [{ state: "frozen", ySplit: 4 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToHeight: 0 } });
  const symbol = { EUR: "€", USD: "$", GBP: "£" }[ctx.currency] ?? ctx.currency;
  const formats = { text: "@", money: `#,##0.00 "${symbol}"`, number: "#,##0.##", km: '#,##0 "km"', date: "dd.mm.yyyy", percent: '0.0"%"' };
  ws.addRow([r.title]).font = { bold: true, size: 16, color: { argb: "FF102A56" } };
  ws.addRow([`${ctx.companyName} · ${r.subtitle}`]).font = { color: { argb: "FF5B6B86" } };
  ws.addRow([]);
  const head = ws.addRow(r.columns.map((c) => c.label));
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155EEF" } };
  });
  for (const row of r.rows) {
    ws.addRow(r.columns.map((c) => {
      const v = row[c.key];
      if (v === null || v === undefined || v === "") return null;
      return c.type === "date" ? new Date(`${v}T00:00:00Z`) : v; // text stays text in xlsx, so it can not become a formula
    }));
  }
  const first = 5, last = 4 + r.rows.length;
  if (r.rows.length && r.columns.some((c) => c.total)) {
    const totals = columnTotals(r);
    const row = ws.addRow(r.columns.map((c, i) => {
      const letter = ws.getColumn(i + 1).letter;
      return c.total ? { formula: `SUM(${letter}${first}:${letter}${last})`, result: totals[c.key] } : i === 0 ? ctx.t("Total") : null;
    }));
    row.font = { bold: true };
    row.eachCell((c) => (c.border = { top: { style: "thin" } }));
  }
  r.columns.forEach((c, i) => {
    const column = ws.getColumn(i + 1);
    const longest = Math.max(c.label.length, ...r.rows.slice(0, 500).map((row) => (c.type === "text" ? String(row[c.key] ?? "").length : 11)));
    column.width = Math.min(48, longest + 3);
    for (let n = first; n <= ws.rowCount; n++) ws.getCell(n, i + 1).numFmt = formats[c.type];
  });
  if (r.rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: r.columns.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const FONT = (weight: string) => path.join(process.cwd(), "node_modules/@expo-google-fonts/geist", weight, `Geist_${weight}.ttf`);
const INK = "#1B2A41", MUTED = "#5B6B86", LINE = "#DCE3EE", BLUE = "#155EEF", NAVY = "#102A56";

export function toPdf(r: Report, ctx: Ctx): Promise<Buffer> {
  // The full fleet table has too many columns for paper; the PDF keeps the ones people read.
  const skip = r.id === "fleet" ? ["vin", "engine", "transmission", "purchased", "price", "category"] : [];
  const columns = r.columns.filter((c) => !skip.includes(c.key));
  const doc = new PDFDocument({ size: "A4", layout: columns.length > 5 ? "landscape" : "portrait", margin: 36, bufferPages: true, info: { Title: r.title, Author: ctx.companyName } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  doc.registerFont("regular", FONT("400Regular")).registerFont("bold", FONT("600SemiBold"));

  const left = 36, width = doc.page.width - 72, bottom = doc.page.height - 50;
  const clip = (s: string, max: number, font: string, size: number) => {
    doc.font(font).fontSize(size);
    if (doc.widthOfString(s) <= max) return s;
    while (s.length > 1 && doc.widthOfString(s + "…") > max) s = s.slice(0, -1);
    return s.trimEnd() + "…";
  };

  doc.rect(0, 0, doc.page.width, 6).fill(BLUE);
  doc.font("bold").fontSize(9).fillColor(BLUE).text(ctx.companyName, left, 28);
  doc.font("bold").fontSize(20).fillColor(NAVY).text(r.title, left, 42);
  doc.font("regular").fontSize(10).fillColor(MUTED).text(r.subtitle, left, 68);
  let y = 94;

  if (r.summary.length) {
    const w = (width - 12 * (r.summary.length - 1)) / r.summary.length;
    r.summary.forEach((s, i) => {
      const x = left + i * (w + 12);
      doc.roundedRect(x, y, w, 44, 5).lineWidth(0.75).strokeColor(LINE).stroke();
      doc.fillColor(MUTED).text(clip(s.label, w - 20, "regular", 8), x + 10, y + 9, { lineBreak: false });
      doc.fillColor(INK).text(clip(s.value, w - 20, "bold", 13), x + 10, y + 21, { lineBreak: false });
    });
    y += 60;
  }

  if (r.chart && r.chart.values.some((v) => v > 0)) {
    const { labels, values, type, title } = r.chart;
    const h = 120, max = Math.max(...values), slot = width / values.length, bar = Math.min(24, slot * 0.6);
    doc.font("bold").fontSize(9).fillColor(INK).text(title, left, y);
    const baseY = y + 26 + h;
    const everyNth = Math.ceil(labels.length / 24);
    values.forEach((v, i) => {
      const bh = (v / max) * h, cx = left + slot * (i + 0.5);
      if (bh > 0) doc.rect(cx - bar / 2, baseY - bh, bar, bh).fill(BLUE);
      if (i % everyNth === 0) doc.fillColor(MUTED).text(clip(labels[i], slot * everyNth - 4, "regular", 7), cx - (slot * everyNth) / 2 + 2, baseY + 5, { width: slot * everyNth - 4, align: "center", lineBreak: false });
      if (v > 0 && slot > 38) doc.font("regular").fontSize(7).fillColor(INK).text(type === "money" ? ctx.f.moneyShort(v) : formatCell(v, type, ctx.f), cx - slot / 2, baseY - bh - 10, { width: slot, align: "center", lineBreak: false });
    });
    doc.moveTo(left, baseY).lineTo(left + width, baseY).lineWidth(0.75).strokeColor(LINE).stroke();
    y = baseY + 28;
  }

  const units = columns.reduce((s, c) => s + (c.width ?? 1), 0);
  const size = columns.length > 10 ? 6.5 : 8, rowH = 17;
  const widths = columns.map((c) => ((c.width ?? 1) / units) * width);
  const drawRow = (cells: string[], font: string, color: string) => {
    let x = left;
    cells.forEach((s, i) => {
      const right = !["text", "date"].includes(columns[i].type);
      doc.fillColor(color).text(clip(s, widths[i] - 8, font, size), x + 4, y + 5, { width: widths[i] - 8, align: right ? "right" : "left", lineBreak: false });
      x += widths[i];
    });
    y += rowH;
  };
  const header = () => { doc.rect(left, y, width, rowH).fill(NAVY); drawRow(columns.map((c) => c.label), "bold", "#FFFFFF"); };
  const room = () => { if (y + rowH > bottom) { doc.addPage(); y = 36; header(); } };

  if (!r.rows.length) {
    doc.font("regular").fontSize(10).fillColor(MUTED).text(ctx.t("Nothing to report for this selection."), left, y);
  } else {
    header();
    for (const row of r.rows) {
      room();
      doc.moveTo(left, y + rowH).lineTo(left + width, y + rowH).lineWidth(0.5).strokeColor(LINE).stroke();
      drawRow(columns.map((c) => formatCell(row[c.key], c.type, ctx.f)), "regular", INK);
    }
    if (columns.some((c) => c.total)) {
      room();
      const totals = columnTotals(r);
      doc.rect(left, y, width, rowH).fill("#EEF4FF");
      drawRow(columns.map((c, i) => (c.total ? formatCell(totals[c.key], c.type, ctx.f) : i === 0 ? ctx.t("Total") : "")), "bold", NAVY);
    }
  }

  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font("regular").fontSize(8).fillColor(MUTED)
      .text(`${ctx.t("Created")} ${ctx.f.dateTime(new Date())}`, left, doc.page.height - 30, { lineBreak: false })
      .text(`${i + 1} / ${pages}`, left, doc.page.height - 30, { width, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
