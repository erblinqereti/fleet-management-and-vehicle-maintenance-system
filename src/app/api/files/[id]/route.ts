import { and, eq, or } from "drizzle-orm";
import sharp from "sharp";
import { can } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import { vehicleScope } from "@/server/auth";
import { db } from "@/server/db";
import { guarded, notFoundResponse } from "@/server/route";
import { documents, files, problemReports, vehicles } from "@/server/schema";
import { store } from "@/server/storage";

/** Files are never public. Employees get vehicle photos of their vehicles and photos of reports they can see. */
export async function GET(req: Request, { params }: RouteContext<"/api/files/[id]">) {
  const { id } = await params;
  return guarded(null, async (user) => {
    if (!isUuid(id)) return notFoundResponse();
    const [file] = await db.select().from(files).where(eq(files.id, id));
    if (!file) return notFoundResponse();
    if (!can(user, "documents.manage")) {
      const [photo] = await db.select({ id: vehicles.id }).from(vehicles).where(and(eq(vehicles.imageFileId, id), vehicleScope(user))).limit(1);
      const [report] = await db.select({ id: documents.id }).from(documents)
        .innerJoin(problemReports, eq(problemReports.id, documents.problemReportId)).innerJoin(vehicles, eq(vehicles.id, documents.vehicleId))
        .where(and(eq(documents.fileId, id), or(eq(problemReports.reportedBy, user.id), vehicleScope(user)))).limit(1);
      if (!photo && !report) return notFoundResponse();
    }
    let data = await store.get(file.storageKey).catch(() => null);
    if (!data) return notFoundResponse();
    const url = new URL(req.url);
    const image = file.mime.startsWith("image/");
    if (image && url.searchParams.get("size") === "small") data = await sharp(data).resize({ width: 480, height: 360, fit: "cover" }).webp({ quality: 74 }).toBuffer();
    const inline = (image || file.mime === "application/pdf") && url.searchParams.get("download") === null;
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": file.mime, "Content-Length": String(data.length),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  });
}
