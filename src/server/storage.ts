import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { db, type Tx } from "./db";
import { documents, files, vehicles } from "./schema";

/** Swap this object to store files elsewhere (S3, Azure, …). Nothing else touches the disk. */
export interface FileStore {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const root = () => path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR ?? "./data/uploads");
function locate(key: string) {
  if (!/^[0-9a-f]{2}\/[0-9a-f-]{36}$/.test(key)) throw new Error("Invalid storage key");
  return path.join(root(), key);
}
export const store: FileStore = {
  async put(key, data) {
    const file = locate(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data, { flag: "wx" });
  },
  get: (key) => readFile(locate(key)),
  remove: (key) => rm(locate(key), { force: true }),
};

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export class UploadError extends Error {}

/** Decides by content, not by the name or type the browser claims. */
export function sniff(data: Buffer, name: string): string | null {
  const ext = path.extname(name).toLowerCase();
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data.subarray(0, 4).toString("latin1") === "RIFF" && data.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (data[0] === 0x50 && data[1] === 0x4b && data[2] === 3 && data[3] === 4) {
    if (ext === ".docx" && data.includes("word/")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (ext === ".xlsx" && data.includes("xl/")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  return null;
}

export type PreparedFile = { data: Buffer; mime: string; name: string };

export async function prepareUpload(file: File, opts: { imageOnly?: boolean } = {}): Promise<PreparedFile> {
  if (file.size > MAX_FILE_BYTES) throw new UploadError("The file is larger than 10 MB.");
  const raw = Buffer.from(await file.arrayBuffer());
  const mime = sniff(raw, file.name);
  if (!mime || (opts.imageOnly && !mime.startsWith("image/"))) {
    throw new UploadError(opts.imageOnly ? "Use a JPG, PNG or WebP image." : "Use a PDF, JPG, PNG, WebP, Word or Excel file.");
  }
  const name = path.basename(file.name).replace(/[\u0000-\u001f"\\]/g, "").slice(-120) || "file";
  if (!mime.startsWith("image/")) return { data: raw, mime, name };
  try {
    // Re-encoding drops hidden data such as the GPS position in phone photos.
    const data = await sharp(raw, { limitInputPixels: 60_000_000 }).rotate()
      .resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return { data, mime: "image/webp", name: name.replace(/\.\w+$/, "") + ".webp" };
  } catch {
    throw new UploadError("The image could not be read. It may be damaged.");
  }
}

export async function saveFile(tx: Tx, file: PreparedFile, userId: string | null) {
  const uuid = randomUUID();
  const storageKey = `${uuid.slice(0, 2)}/${uuid}`;
  await store.put(storageKey, file.data);
  const [row] = await tx.insert(files)
    .values({ storageKey, originalName: file.name, mime: file.mime, size: file.data.length, uploadedBy: userId }).returning();
  return row;
}

/** Removes files that nothing points to any more. Call after the transaction that dropped the reference. */
export async function removeUnusedFiles(ids: (string | null | undefined)[]) {
  const wanted = ids.filter((x): x is string => !!x);
  if (!wanted.length) return;
  const used = new Set([
    ...(await db.select({ id: documents.fileId }).from(documents).where(inArray(documents.fileId, wanted))).map((r) => r.id),
    ...(await db.select({ id: vehicles.imageFileId }).from(vehicles).where(inArray(vehicles.imageFileId, wanted))).map((r) => r.id),
  ]);
  for (const id of wanted.filter((x) => !used.has(x))) {
    const [row] = await db.delete(files).where(eq(files.id, id)).returning();
    if (row) await store.remove(row.storageKey);
  }
}
