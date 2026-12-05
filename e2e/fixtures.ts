import { test as base, type Browser, type BrowserContext } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { e2ePassword } from "./e2e-password";

export const e2eNamespace = (parallelIndex: number) => [
  "e2e",
  process.env.E2E_RUN_ID ?? "local",
  process.env.E2E_WORKER_ID ?? "0",
  parallelIndex,
].join("_");

export function namespacedEntity(entity: string, parallelIndex: number): string {
  return `${e2eNamespace(parallelIndex)}_${entity}`;
}

export function seedProductTitle(parallelIndex: number): string {
  return `E2E product ${e2eNamespace(parallelIndex)}`;
}

export function seedCategoryName(parallelIndex: number): string {
  return `E2E Catalog ${e2eNamespace(parallelIndex)}`;
}

export function syntheticUpload(parallelIndex: number): {
  name: string;
  mimeType: string;
  buffer: Buffer;
} {
  return {
    name: `${namespacedEntity("upload", parallelIndex)}.png`,
    mimeType: "image/png",
    // Minimal 1x1 PNG; it contains no user data or secret.
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  };
}

export const e2e = base.extend<{
  publicContext: BrowserContext;
  buyerContext: BrowserContext;
  sellerContext: BrowserContext;
  buyerStorageStatePath: string;
  sellerStorageStatePath: string;
}>({
  publicContext: async ({ browser }, useFixture) => {
    const context = await browser.newContext();
    // Playwright's fixture callback is not a React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await useFixture(context);
    await context.close();
  },
  buyerContext: async ({ browser, buyerStorageStatePath }, useFixture) => {
    const context = await browser.newContext({ storageState: buyerStorageStatePath });
    // Playwright fixture callbacks are not React hooks.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await useFixture(context);
    await context.close();
  },
  sellerContext: async ({ browser, sellerStorageStatePath }, useFixture) => {
    const context = await browser.newContext({ storageState: sellerStorageStatePath });
    // Playwright fixture callbacks are not React hooks.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await useFixture(context);
    await context.close();
  },
  buyerStorageStatePath: async ({ browser }, useFixture, testInfo) => {
    await createAuthenticatedState(browser, "buyer", testInfo.parallelIndex, useFixture);
  },
  sellerStorageStatePath: async ({ browser }, useFixture, testInfo) => {
    await createAuthenticatedState(browser, "seller", testInfo.parallelIndex, useFixture);
  },
});

type Role = "buyer" | "seller";

async function createAuthenticatedState(
  browser: Browser,
  role: Role,
  parallelIndex: number,
  useFixture: (path: string) => Promise<void>,
): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const run = process.env.E2E_RUN_ID ?? "local";
  const worker = `${process.env.E2E_WORKER_ID ?? "0"}_${parallelIndex}`;
  if (!url || !key || !url.match(/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):/)) {
    throw new Error("Authenticated E2E fixtures require a local Supabase URL and publishable key.");
  }

  const directory = await mkdtemp(join(tmpdir(), `ver-o-preco-e2e-${run}-${worker}-`));
  try {
    const path = join(directory, `${role}-storage-state.json`);
    let context: BrowserContext | undefined;
    try {
      context = await browser.newContext();
      const page = await context.newPage();
      const email = `e2e_${run}_${worker}.${role}@example.test`;
      const session = await page.evaluate(async ({ url, key, email }) => {
        const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
          method: "POST",
          headers: { apikey: key, "content-type": "application/json" },
          body: JSON.stringify({ email, password: e2ePassword() }),
        });
        if (!response.ok) throw new Error(`Supabase E2E sign-in failed (${response.status}).`);
        return response.json() as Promise<{ access_token: string; refresh_token: string; expires_in: number; expires_at?: number; token_type: string; user: unknown }>;
      }, { url, key, email });
      const storageKey = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
      await page.evaluate(({ storageKey, session }) => localStorage.setItem(storageKey, JSON.stringify(session)), { storageKey, session });
      await context.storageState({ path });
      await page.close();
      // Playwright fixture callbacks are not React hooks.
      // eslint-disable-next-line react-hooks/rules-of-hooks
      await useFixture(path);
    } finally {
      await context?.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
