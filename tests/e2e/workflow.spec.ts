import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page, type Request } from "@playwright/test";
import { Pool } from "pg";

test.describe.configure({ mode: "serial" });

const pool = new Pool({ connectionString: process.env.E2E_DATABASE_URL });
const one = async (q: string, v: unknown[] = []) => (await pool.query(q, v)).rows[0];
const PASSWORD = "a-long-password-1", TEMPORARY = "temporary-pass-1";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAPUlEQVRIie3VsQ0AMAwCsD7Be/y/8ULPaAdL2SNFBJ90T+ZYXKeOcM07VYFEZQ4SxeKwWCwGi8NisZivWLx3K3u7F9sJuQAAAABJRU5ErkJggg==", "base64");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Tirane" }).format(new Date());
const pages: Record<string, Page> = {};
const errors: string[] = [];

async function open(browser: Browser, who: string) {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/status of (401|403|404)/.test(m.text())) errors.push(`${who}: ${m.text()}`); });
  return (pages[who] = page);
}
const field = (at: Page | Locator, name: string) => at.locator(`[name="${name}"]`);
async function fill(at: Page | Locator, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const el = field(at, name);
    if ((await el.evaluate((e) => e.tagName)) === "SELECT") await el.selectOption(value); else await el.fill(value);
  }
}
const button = (at: Page | Locator, name: string) => at.getByRole("button", { name, exact: true });
const dialog = (p: Page) => p.getByRole("dialog");
async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await fill(page, { email, password });
  await button(page, "Sign in").click();
}
const vehicleId = async (registration: string) => (await one("select id from vehicles where registration = $1", [registration])).id as string;

test.afterAll(async () => { await pool.end(); });

test("first start creates the admin, once", async ({ browser }) => {
  const page = await open(browser, "admin");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/(login|setup)/);
  await page.goto("/setup");
  await fill(page, { companyName: "Test Fleet", name: "Ada Admin", email: "admin@test.local", password: "short" });
  await button(page, "Create account").click();
  await expect(page.getByText("Use at least 10 characters").first()).toBeVisible();
  await fill(page, { password: PASSWORD });
  await button(page, "Create account").click();
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.getByText("Add your first vehicle")).toBeVisible();
  const visitor = await open(browser, "visitor");
  await visitor.goto("/setup");
  await expect(visitor).toHaveURL(/login/);
});

test("admin adds a manager and an employee, who must replace their password", async ({ browser }) => {
  const admin = pages.admin;
  await admin.goto("/users");
  for (const role of ["manager", "employee"]) {
    await button(admin, "Add user").first().click();
    await fill(dialog(admin), { name: `Test ${role}`, email: `${role}@test.local`, role, password: TEMPORARY });
    await button(dialog(admin), "Save").click();
    await expect(dialog(admin)).toBeHidden();
    await expect(admin.getByText(`${role}@test.local`)).toBeVisible();
    const page = await open(browser, role);
    await signIn(page, `${role}@test.local`, TEMPORARY);
    await expect(page).toHaveURL(/change-password/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/change-password/);
    await fill(page, { current: TEMPORARY, password: PASSWORD, repeat: PASSWORD });
    await page.locator("form button[type=submit]").last().click();
    await expect(page).toHaveURL(/dashboard/);
  }
});

test("manager adds a vehicle; duplicates are refused", async () => {
  const page = pages.manager;
  await page.goto("/vehicles/new");
  const employee = (await one("select id from users where role = 'employee'")).id;
  const golf = { manufacturer: "Volkswagen", model: "Golf", fuelType: "diesel", mileage: "100000", mileageDate: "2026-01-10", vin: "WVWZZZ1KZ8W000001" };
  await fill(page, { registration: "01-123-AB", ...golf, driverId: employee, insuranceExpiry: "2020-01-01" });
  await field(page, "image").setInputFiles({ name: "car.png", mimeType: "image/png", buffer: PNG });
  await page.locator("form button[type=submit]").last().click();
  await expect(page).toHaveURL(/vehicles\/[0-9a-f-]{36}/);
  await expect(page.getByText("01-123-AB").first()).toBeVisible();

  await page.goto("/vehicles/new");
  await fill(page, { ...golf, registration: "01 123 ab" });
  await field(page, "model").focus();
  await expect(page.getByText(/Already used by/)).toBeVisible();
  await page.locator("form button[type=submit]").last().click();
  await expect(page.getByText("already used by another vehicle").first()).toBeVisible();
  await fill(page, { registration: "02-222-BB", vin: "" });
  await page.locator("form button[type=submit]").last().click();
  await expect(page).toHaveURL(/vehicles\/[0-9a-f-]{36}/);
  expect((await one("select count(*)::int as n from vehicles")).n).toBe(2);
});

let managerRequest: Request;
test("a logged service reaches history, mileage, costs, reminders and dashboard", async () => {
  const page = pages.manager, id = await vehicleId("01-123-AB");
  await page.goto(`/maintenance/new?vehicle=${id}`);
  await field(page, "categoryId").selectOption({ label: "Engine oil replacement" });
  await fill(page, { mileage: "99000", partsCost: "80", laborCost: "45,50", invoiceNumber: "INV-777", description: "Oil 5W-30" });
  await button(page, "Save service").click();
  await expect(page.getByText("Lower than an earlier odometer reading of this vehicle").first()).toBeVisible();
  await fill(page, { mileage: "105.000" });
  await page.locator('input[type=file]').setInputFiles({ name: "invoice.png", mimeType: "image/png", buffer: PNG });
  await button(page, "Save service").click();
  await expect(page).not.toHaveURL(/maintenance\/new/);

  await page.goto(`/vehicles/${id}?tab=maintenance`);
  await expect(page.getByText("€125.50").first()).toBeVisible();
  await page.goto(`/vehicles/${id}`);
  await expect(page.getByText("105,000 km").first()).toBeVisible();
  await page.goto("/expenses?view=list");
  await expect(page.getByText("€125.50").first()).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByText("€125.50").first()).toBeVisible();
  await expect(page.getByText("Insurance expired")).toBeVisible();
});

test("schedule, start, postpone and complete an appointment", async () => {
  const page = pages.manager, id = await vehicleId("02-222-BB");
  await page.goto(`/maintenance/new?mode=schedule&vehicle=${id}`);
  await field(page, "categoryId").selectOption({ label: "Brake pads" });
  await fill(page, { scheduledDate: today() });
  const sent = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await button(page, "Save appointment").click();
  managerRequest = await sent;
  await expect(page).not.toHaveURL(/maintenance\/new/);
  const job = (await one("select id from maintenance_records where vehicle_id = $1", [id])).id;
  await page.goto("/calendar");
  await expect(page.getByText("02-222-BB").first()).toBeVisible();
  await page.goto(`/maintenance/${job}`);
  await button(page, "Postpone").click();
  await fill(dialog(page), { date: "2031-01-15" });
  await button(dialog(page), "Postpone").click();
  await expect(page.getByText("15 Jan 2031").first()).toBeVisible();
  await button(page, "Start work").click();
  await expect(page.getByText("In progress").first()).toBeVisible();
  expect((await one("select status from vehicles where id = $1", [id])).status).toBe("in_maintenance");
  await page.getByRole("link", { name: /Complete/ }).first().click();
  await fill(page, { mileage: "101000", partsCost: "60" });
  await button(page, "Save service").click();
  await expect.poll(async () => (await one("select status from vehicles where id = $1", [id])).status).toBe("operational");
});

test("employee sees only the assigned vehicle and reports mileage", async () => {
  const page = pages.employee, mine = await vehicleId("01-123-AB"), other = await vehicleId("02-222-BB");
  await page.goto("/dashboard");
  await expect(page.getByText("01-123-AB").first()).toBeVisible();
  await expect(page.getByText("02-222-BB")).toHaveCount(0);
  await page.goto(`/vehicles/${mine}`);
  await expect(page.getByText(/€/)).toHaveCount(0);
  await button(page, "Update mileage").first().click();
  await fill(dialog(page), { reading: "205500" });
  await button(dialog(page), "Save").click();
  await dialog(page).getByLabel("The number is correct").waitFor();
  await fill(dialog(page), { reading: "105500" });
  await button(dialog(page), "Save").click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText("105,500 km").first()).toBeVisible();
  for (const path of [`/vehicles/${other}`, "/expenses", "/users", "/settings", "/reports", "/activity", "/documents", "/maintenance/new", "/vehicles/new", "/vehicles/import", "/providers", "/vehicles/qr"]) {
    await page.goto(path);
    await expect(page.getByText("Page not found"), path).toBeVisible();
  }
});

test("the server refuses requests the role does not allow", async ({ request }) => {
  const file = (await one("select file_id from documents where maintenance_id is not null")).file_id;
  const paths = ["/api/reports/fleet?format=csv", "/api/backup", "/api/import-template", `/api/files/${file}`];
  for (const p of paths) {
    expect((await request.get(p)).status(), `visitor ${p}`).toBe(401);
    expect([403, 404], `employee ${p}`).toContain((await pages.employee.request.get(p)).status());
  }
  expect((await pages.manager.request.get("/api/backup")).status()).toBe(403);
  expect((await pages.manager.request.get(`/api/files/${file}`)).status()).toBe(200);
  expect(await (await pages.employee.request.get("/api/search?q=02-222")).json()).toEqual([]);

  // The exact request of the manager, sent without a session, as the employee, and as the manager again to prove it works.
  const headers = managerRequest.headers();
  delete headers.cookie; delete headers["content-length"];
  const send = async (client: typeof request) => (await client.post(managerRequest.url(), { headers, data: managerRequest.postDataBuffer()! })).text();
  const total = async () => (await one("select count(*)::int as n from maintenance_records")).n as number;
  const before = await total();
  expect(await send(request)).toContain("Your session has ended.");
  expect(await send(pages.employee.request)).toContain("You do not have permission to do this.");
  expect(await total()).toBe(before);
  await send(pages.manager.request);
  expect(await total()).toBe(before + 1);
  await pool.query("delete from maintenance_records where number = (select max(number) from maintenance_records)");
});

test("QR code: a pool car without assignment, then problem to maintenance job", async () => {
  const { qr_token: token, id } = await one("select qr_token, id from vehicles where registration = '02-222-BB'");
  const page = pages.employee, manager = pages.manager;
  await page.goto(`/q/${token}`);
  await fill(page, { reading: "101500" });
  await page.locator("form button[type=submit]").click();
  await expect(page.getByText("101,500 km").first()).toBeVisible();
  await page.goto(`/q/${token}?tab=problem`);
  await fill(page, { category: "brakes", priority: "critical", description: "Pedal feels soft" });
  await field(page, "photos").setInputFiles({ name: "brake.png", mimeType: "image/png", buffer: PNG });
  await button(page, "Send report").click();
  await expect(page).toHaveURL(/problems\/[0-9a-f-]{36}/);
  await expect(page.getByText("Pedal feels soft").first()).toBeVisible();
  const problem = page.url().split("/").pop()!;

  await manager.goto("/dashboard");
  await expect(manager.getByText("Brake problem").first()).toBeVisible();
  await manager.goto(`/problems/${problem}`);
  await manager.getByRole("link", { name: "Create maintenance job" }).click();
  await field(manager, "categoryId").selectOption({ label: "Brake discs" });
  if (await field(manager, "scheduledDate").inputValue() === "") await fill(manager, { scheduledDate: today() });
  await button(manager, "Save appointment").click();
  await expect.poll(async () => (await one("select status from problem_reports where id = $1", [problem])).status).toBe("converted");
  const job = (await one("select id from maintenance_records where problem_report_id = $1", [problem])).id;
  await manager.goto(`/maintenance/${job}/edit?complete=1`);
  await fill(manager, { mileage: "101600" });
  await button(manager, "Save service").click();
  await expect.poll(async () => (await one("select status from problem_reports where id = $1", [problem])).status).toBe("resolved");
  await page.goto(`/problems/${problem}`);
  await expect(page.getByText("Resolved").first()).toBeVisible();
  expect(id).toBeTruthy();
});

test("documents update expiry dates and disguised files are refused", async () => {
  const page = pages.manager, id = await vehicleId("01-123-AB");
  await page.goto(`/vehicles/${id}?tab=documents`);
  await button(page, "Upload document").first().click();
  const box = dialog(page);
  await fill(box, { type: "insurance", expiresAt: "2031-05-31" });
  await field(box, "file").setInputFiles({ name: "policy.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
  await button(box, "Upload").click();
  await expect(box.locator("[aria-invalid=true]").first()).toBeVisible();
  await field(box, "file").setInputFiles({ name: "policy.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  await button(box, "Upload").click();
  await expect(box).toBeHidden();
  expect((await one("select insurance_expiry::text as d from vehicles where id = $1", [id])).d).toBe("2031-05-31");
});

test("expenses, search and every report export", async () => {
  const page = pages.manager;
  await page.goto("/expenses");
  await button(page, "Add expense").first().click();
  await fill(dialog(page), { category: "fuel", amount: "1.250", liters: "45,5", description: "Diesel depot" });
  await button(dialog(page), "Save").click();
  await expect(dialog(page)).toBeHidden();
  expect(Number((await one("select amount from expenses")).amount)).toBe(1250);
  const hits = await (await page.request.get("/api/search?q=INV-777")).json();
  expect(hits.length).toBeGreaterThan(0);
  const id = await vehicleId("01-123-AB");
  const reports = [...readFileSync("src/server/reports.ts", "utf8").match(/REPORTS = \{([\s\S]*?)\} as const/)![1].matchAll(/"?([\w-]+)"?: "/g)].map((m) => m[1]);
  expect(reports.length).toBeGreaterThanOrEqual(9);
  for (const r of reports) for (const [format, start] of [["pdf", "%PDF"], ["xlsx", "PK"], ["csv", "\uFEFF"]]) {
    const res = await page.request.get(`/api/reports/${r}?format=${format}&vehicle=${id}`);
    expect(res.status(), `${r}.${format}`).toBe(200);
    expect((await res.body()).toString("utf8").startsWith(start), `${r}.${format}`).toBe(true);
  }
});

test("dashboard totals equal the database", async () => {
  const page = pages.admin;
  const sums = await one(`select coalesce(sum(amount), 0)::float as total from cost_ledger where date >= date_trunc('month', $1::date) and category in ('maintenance', 'parts', 'labor', 'tires')`, [today()]);
  await page.goto("/dashboard");
  const money = "€" + sums.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await expect(page.locator("main").getByText(money).first()).toBeVisible();
});

test("the interface switches to Albanian", async () => {
  const page = pages.manager;
  await page.goto("/account");
  await button(page, "Shqip").click();
  await expect(page.getByRole("link", { name: "Automjetet" }).first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "sq");
  await pool.query("update users set locale = 'en'");
});

test("blocking a user ends the session at once", async () => {
  await pool.query("update users set active = false where role = 'employee'");
  await pages.employee.goto("/dashboard");
  await expect(pages.employee).toHaveURL(/login/);
  await pool.query("update users set active = true");
});

test("backup, delete, restore", async () => {
  const page = pages.admin, id = await vehicleId("01-123-AB");
  const zip = await (await page.request.get("/api/backup")).body();
  await page.goto(`/vehicles/${id}`);
  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: "Archive vehicle" }).click();
  await button(dialog(page), "Archive vehicle").click();
  await expect.poll(async () => (await one("select archived_at from vehicles where id = $1", [id])).archived_at).not.toBeNull();
  await page.goto("/settings?tab=data");
  await button(page, "Restore backup").click();
  await field(dialog(page), "file").setInputFiles({ name: "backup.zip", mimeType: "application/zip", buffer: zip });
  await fill(dialog(page), { confirm: "RESTORE" });
  await button(dialog(page), "Replace all data").click();
  await expect(page).toHaveURL(/login/);
  expect((await one("select archived_at from vehicles where id = $1", [id])).archived_at).toBeNull();
  await signIn(page, "admin@test.local", PASSWORD);
  await expect(page).toHaveURL(/dashboard/);
});

test("repeated wrong passwords lock the account for a while", async ({ page }) => {
  for (let i = 0; i < 8; i++) {
    await signIn(page, "manager@test.local", `wrong-password-${i}`);
    await expect(page.getByText("The email address or password is not correct.").first()).toBeVisible();
  }
  await signIn(page, "manager@test.local", PASSWORD);
  await expect(page.getByText(/Too many failed attempts/).first()).toBeVisible();
});

test("no errors in the browser console", () => expect(errors).toEqual([]));
