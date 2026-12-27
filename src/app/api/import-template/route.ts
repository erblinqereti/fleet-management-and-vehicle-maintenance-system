import { getI18n } from "@/server/auth";
import { importTemplate } from "@/server/import";
import { download, guarded } from "@/server/route";

export const GET = () => guarded("vehicles.manage", async () =>
  download(await importTemplate((await getI18n()).t), "vehicle-import-template.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
