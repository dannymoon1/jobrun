import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: real browser, real dev server, seeded database.
 *   E2E_DATABASE_URL=postgresql://…/jobrun_e2e npm run test:e2e
 * First time: npx playwright install chromium
 * (or set PW_CHROME_PATH to an installed Chrome/Chromium).
 */
const PORT = Number(process.env.E2E_PORT ?? 3210);
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://jobrun:jobrun@localhost:5432/jobrun_e2e";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1, // tests share one seeded database
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    ...devices["Pixel 7"], // mobile-first
    launchOptions: process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : undefined,
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      DATABASE_URL: DB,
      ENABLE_DEV_LOGIN: "true",
      APP_URL: `http://localhost:${PORT}`,
      AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-secret-0123456789abcdef",
      STORAGE_LOCAL_DIR: ".uploads-e2e",
      S3_BUCKET: "",
      RESEND_API_KEY: "",
      PAYSTACK_SECRET_KEY: "",
    },
  },
});
