import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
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
    // Next 16 bloqueia HMR cross-origin; fixar o hostname evita que o runtime
    // de dev deixe de hidratar quando acessado por 127.0.0.1.
      command: process.env.CI
        ? "bun run build && bun run start -- -H 127.0.0.1 -p 3000"
        : "bun run dev -- -H 127.0.0.1 -p 3000",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.invalid",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "placeholder-key",
        NEXT_PUBLIC_SITE_URL: baseURL,
      },
  },
});
