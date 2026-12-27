import { audit } from "@/server/audit";
import { createBackup } from "@/server/backup";
import { db } from "@/server/db";
import { download, guarded } from "@/server/route";

export const GET = () => guarded("database.manage", async (user) => {
  const { data } = await createBackup();
  await audit(db, user, "backup", "database", { label: "" });
  return download(data, `fleet-backup-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.zip`, "application/zip");
});
