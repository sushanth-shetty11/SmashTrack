import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// Make NEXT_PUBLIC_SUPABASE_* from .env.local available to the test process as well.
loadEnvConfig(process.cwd());

const port = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    // Locally use the installed Chrome so no browser download is needed; CI installs Chromium.
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [
    {
      name: "mobile",
      // The app is mobile-first: always verify at 390x844.
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: process.env.CI ? `npm run start -- -p ${port}` : `npm run dev -- -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
