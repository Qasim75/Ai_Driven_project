import { defineConfig, devices } from "@playwright/test";

/** E2E runs against the dev servers: start Postgres/Redis, API (:4000) and web (:5173) first. */
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
