import { defineConfig, devices } from "@playwright/test";

const databaseUrl = process.env.E2E_DATABASE_URL ?? "postgres://fleet:fleet@localhost:5432/fleet_e2e_test";
if (!new URL(databaseUrl).pathname.endsWith("_test")) throw new Error("These tests empty the database. Its name must end in _test.");
process.env.E2E_DATABASE_URL = databaseUrl;
const port = 3100;

/** Runs against the production build: `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: { baseURL: `http://localhost:${port}`, ...devices["Desktop Chrome"], screenshot: "only-on-failure", actionTimeout: 7_000 },
  webServer: {
    command: `npx tsx tests/e2e/reset.ts && npx next start -p ${port}`, url: `http://localhost:${port}/login`, reuseExistingServer: false,
    env: { E2E_DATABASE_URL: databaseUrl, DATABASE_URL: databaseUrl, UPLOAD_DIR: "./test-results/uploads", APP_URL: `http://localhost:${port}`, SMTP_HOST: "", SMTP_FROM: "" },
  },
});
