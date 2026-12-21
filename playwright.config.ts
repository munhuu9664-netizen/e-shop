import { defineConfig, devices } from "@playwright/test";

/** E2E against a running app: E2E_BASE_URL (default http://localhost:3300 = `next start -p 3300`). */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  // Streamed sections query a remote Neon DB; cold queries can take a few seconds.
  expect: { timeout: 10_000 },
  fullyParallel: false,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3300",
    locale: "mn-MN",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    // 375 px: the narrowest common phone width (plan phase 9 criterion).
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 375, height: 740 } } },
  ],
});
