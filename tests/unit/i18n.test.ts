import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { LABELS } from "@/lib/constants";
import { createT } from "@/lib/i18n";
import { sq } from "@/lib/sq";

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : []; });
const STR = String.raw`"((?:[^"\\]|\\.)*)"`;

/** Every English text the interface can show. */
export function usedTexts() {
  const out = new Set<string>();
  const add = (src: string, re: RegExp, group = 1) => { for (const m of src.matchAll(re)) if (m[group]) out.add(m[group]); };
  for (const file of files("src")) {
    if (file.endsWith("sq.ts")) continue;
    const src = readFileSync(file, "utf8");
    add(src, new RegExp(String.raw`\bt\(${STR}`, "g"));
    for (const m of src.matchAll(/\bt\(([^()"]*\?[^()]*)\)/g)) add(m[1], new RegExp(`[?:] ${STR}`, "g"));
    add(src, new RegExp(String.raw`(?:ActionError|UploadError)\(${STR}`, "g"));
    add(src, new RegExp(String.raw`FieldError\("[^"]*", (?:[^";]*\? )?${STR}(?: : ${STR})?`, "g"));
    add(src, new RegExp(String.raw`FieldError\("[^"]*", [^";]*\? ${STR} : ${STR}`, "g"), 2);
    add(src, new RegExp(String.raw`\bcol\("[^"]*", ${STR}`, "g"));
    add(src, new RegExp(String.raw`\b(?:label|message|title): ${STR}`, "g"));
    for (const line of src.split("\n")) if (/FieldError\(|ActionError\(/.test(line)) add(line, /"([A-Z][^"]{3,})"/g);
    if (/src\/actions/.test(file)) for (const m of src.matchAll(/message: ([^}\n]*)/g)) add(m[1], new RegExp(STR, "g"));
    if (/lib\/schemas\.ts|server\/(action|settings)\.ts/.test(file)) add(src, /"([A-Z][^"]{3,})"/g);
  }
  const lists = readFileSync("src/components/lists.tsx", "utf8").match(/FIELD_NAMES[^{]*\{([\s\S]*?)\n\};/)![1];
  add(lists, /: "([^"]+)"/g);
  add(readFileSync("src/server/reports.ts", "utf8").match(/REPORTS = \{([\s\S]*?)\} as const/)![1], /: "([^"]+)"/g);
  for (const m of readFileSync("src/server/import.ts", "utf8").match(/FIELDS = \[([\s\S]*?)\] as const/)![1].matchAll(/\["\w+", "([^"]+)"/g)) out.add(m[1]);
  add(readFileSync("drizzle/0001_ledger_and_defaults.sql", "utf8"), /^ {2}\('([^']+)', (?:true|false), /gm);
  add(readFileSync("src/server/demo.ts", "utf8").match(/DEPARTMENTS = \[(.*?)\]/)![1], /"([^"]+)"/g);
  for (const group of Object.values(LABELS)) for (const text of Object.values(group)) if (text) out.add(text);
  return [...out].filter((s) => /[A-Za-z]{2}/.test(s) && !["km", "RESTORE"].includes(s) && !s.startsWith("/") && !s.startsWith("Europe/"));
}

test("every text has an Albanian translation", () => {
  expect(usedTexts().filter((s) => !(s in sq))).toEqual([]);
});
/** Not shown to users, or the same in every language. */
const FIXED = ["Shqip", "English", "Excel", "Your session", "Not found", "Content-Type", "Content-Disposition", "Content-Length", "Cache-Control", "Volkswagen", "Golf",
  "Arben Krasniqi", "Invalid storage key", "System", "Email is not set up. Fill in SMTP_HOST and SMTP_FROM."];
test("no English text is left without a translation", () => {
  const found = new Set<string>();
  for (const file of files("src")) {
    if (/(sq|format|demo)\.ts$/.test(file)) continue;
    for (const m of readFileSync(file, "utf8").replace(/\/\/.*/g, "").matchAll(/"([A-Z][a-z]+(?:[ ,.’'\w“”?:!-]*))"/g)) if (!(m[1] in sq) && !FIXED.includes(m[1])) found.add(m[1]);
  }
  expect([...found]).toEqual([]);
});
test("translations keep the same placeholders", () => {
  const vars = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  expect(Object.entries(sq).filter(([en, al]) => String(vars(en)) !== String(vars(al))).map(([en]) => en)).toEqual([]);
});
test("fills in variables", () => {
  expect(createT("en")("{n} vehicles", { n: 3 })).toBe("3 vehicles");
});
