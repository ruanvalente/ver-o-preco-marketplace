import { defineConfig, devices } from "@playwright/test";

import { resolveE2EAppOrigin } from "./e2e/app-origin";

const baseURL = resolveE2EAppOrigin();
const isRealE2E = process.env.E2E_REAL === "1";

if (isRealE2E) {
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) {
    const value = process.env[name];
    if (!value || value.includes("placeholder") || value.endsWith(".invalid")) {
      throw new Error(`${name} must be configured for E2E_REAL=1`);
    }
  }
}

export default defineConfig({
  testDir: "./e2e",
  // live-policies.spec.ts needs the migrations copied verbatim (issue
  // #144, ADR-0012: no realtime RLS strip anymore) and runs only from
  // playwright.live.config.ts, in the `live-policies` CI job. Keep it out
  // of the default E2E run.
  testIgnore: "live-policies.spec.ts",
  workers: 4,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : "list",
  outputDir: "test-results",
  use: {
    baseURL,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-chromium",
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: {
    // Exercise the same production server in local and CI runs. Four dev
    // workers trigger concurrent on-demand compilation and obscure API health.
    command: "bun run build && bun run start -- -H localhost -p 3000",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.invalid",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "placeholder-key",
      NEXT_PUBLIC_SITE_URL: baseURL,
    },
  },
});
