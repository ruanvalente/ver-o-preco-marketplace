import { defineConfig, devices } from "@playwright/test";

// Live-policy config for issue #117. Runs only e2e/live-policies.spec.ts
// against the ephemeral local Supabase stack, with the migrations intact.
// Unlike the default config, there is no web server here: the tests hit
// the Supabase API directly (Storage, Auth, REST and Realtime), so the
// Next.js app is not built or started. Product-images fixtures are
// uploaded with the ephemeral stack's service-role key, read at runtime
// by the spec (migration 0024 closed direct writes, so the upload route
// is not available in this job); the key is never exported in CI.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "live-policies.spec.ts",
  workers: 1,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]] : "list",
  outputDir: "test-results",
  use: {
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
