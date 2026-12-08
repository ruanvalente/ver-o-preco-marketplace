import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { e2e, seedProductTitle } from "../fixtures";
import { e2ePassword } from "../e2e-password";
import { installSupabaseSessionCookies } from "../supabase-session-cookies";

// Lazy on purpose, same as e2e/favorites/favorites.spec.ts: reading the
// password at module load would fail `playwright test --list` before the
// ephemeral stack is provisioned.
const password = () => e2ePassword();

function uniqueMessage(text: string): string {
  return `${text} ${crypto.randomUUID().slice(0, 8)}`;
}

async function openSeededProduct(page: Page, parallelIndex: number): Promise<void> {
  const title = seedProductTitle(parallelIndex);
  // Scope by q to avoid displacement when other E2E namespaces seed extra products.
  await page.goto(`/products?q=${encodeURIComponent(title)}`);
  await page
    .getByRole("link", { name: `Ver detalhes de ${title}` })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: title }),
  ).toBeVisible();
}

async function openConversationAsBuyer(
  buyerContext: BrowserContext,
  parallelIndex: number,
): Promise<string> {
  const page = await buyerContext.newPage();
  await openSeededProduct(page, parallelIndex);
  await page.getByRole("button", { name: "Conversar com o vendedor" }).click();
  await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  const url = page.url();
  await page.close();
  return url;
}

async function sendMessage(page: Page, text: string): Promise<void> {
  await page.getByLabel("Escreva sua mensagem").fill(text);
  await page.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(
    page.locator('article[aria-label="Sua mensagem"]').filter({ hasText: text }),
  ).toBeVisible({ timeout: 20_000 });
}

async function createThirdPartyContext(
  browser: Browser,
  parallelIndex: number,
): Promise<BrowserContext> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const run = process.env.E2E_RUN_ID ?? "local";
  const worker = `${process.env.E2E_WORKER_ID ?? "0"}_${parallelIndex}`;
  if (!url || !key || !url.match(/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):/)) {
    throw new Error("Third-party E2E context requires a local Supabase URL and publishable key.");
  }

  const email = `e2e_${run}_${worker}.third@example.test`;
  const context = await browser.newContext();
  const page = await context.newPage();
  // The local Supabase stack runs without email confirmation, so sign-up
  // returns a session; if the user already exists (a retried test), fall
  // back to the password sign-in used by the fixtures.
  const session = await page.evaluate(async ({ url, key, email, password }) => {
    const headers = { apikey: key, "content-type": "application/json" };
    const signup = await fetch(`${url}/auth/v1/signup`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password }),
    });
    if (signup.ok) {
      const created = (await signup.json()) as { access_token?: string };
      if (created.access_token) return created;
    }
    const signin = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password }),
    });
    if (!signin.ok) {
      throw new Error(`Supabase E2E third-party sign-in failed (${signin.status}).`);
    }
    return signin.json() as Promise<Record<string, unknown>>;
  }, { url, key, email, password: password() });
  await installSupabaseSessionCookies(context, url, session);
  await page.close();
  return context;
}

e2e.describe("chat por anúncio", () => {
  e2e(
    "troca mensagens entre comprador e vendedor",
    async ({ buyerContext, sellerContext }, testInfo) => {
      const buyerPage = await buyerContext.newPage();
      const buyerText = uniqueMessage("Olá, o produto ainda está disponível?");
      const sellerText = uniqueMessage("Olá! Sim, ainda está disponível.");

      await openSeededProduct(buyerPage, testInfo.parallelIndex);
      await buyerPage
        .getByRole("button", { name: "Conversar com o vendedor" })
        .click();
      await expect(buyerPage).toHaveURL(/\/messages\/[0-9a-f-]{36}$/, {
        timeout: 20_000,
      });
      const conversationUrl = buyerPage.url();

      await sendMessage(buyerPage, buyerText);
      await buyerPage.reload();
      await expect(
        buyerPage
          .locator('article[aria-label="Sua mensagem"]')
          .filter({ hasText: buyerText }),
      ).toBeVisible({ timeout: 20_000 });

      const sellerPage = await sellerContext.newPage();
      await sellerPage.goto(conversationUrl);
      await expect(
        sellerPage
          .locator('article[aria-label="Mensagem recebida"]')
          .filter({ hasText: buyerText }),
      ).toBeVisible({ timeout: 20_000 });

      await sendMessage(sellerPage, sellerText);
      await sellerPage.reload();
      await expect(
        sellerPage
          .locator('article[aria-label="Sua mensagem"]')
          .filter({ hasText: sellerText }),
      ).toBeVisible({ timeout: 20_000 });

      await buyerPage.reload();
      await expect(
        buyerPage
          .locator('article[aria-label="Mensagem recebida"]')
          .filter({ hasText: sellerText }),
      ).toBeVisible({ timeout: 20_000 });
    },
  );

  e2e(
    "mostra ao vendedor que o anúncio é dele",
    async ({ sellerContext }, testInfo) => {
      const page = await sellerContext.newPage();

      await openSeededProduct(page, testInfo.parallelIndex);

      await expect(page.getByText("Este anúncio é seu.")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Conversar com o vendedor" }),
      ).toHaveCount(0);
    },
  );

  e2e(
    "mostra página não encontrada para quem não participa da conversa",
    async ({ buyerContext, browser }, testInfo) => {
      const conversationUrl = await openConversationAsBuyer(
        buyerContext,
        testInfo.parallelIndex,
      );
      const thirdPartyContext = await createThirdPartyContext(
        browser,
        testInfo.parallelIndex,
      );

      try {
        const page = await thirdPartyContext.newPage();
        await page.goto(conversationUrl);
        // notFound() runs after the Suspense boundary starts streaming, so
        // the response keeps status 200; assert the rendered UI instead.
        await expect(
          page.getByRole("heading", { name: "Página não encontrada" }),
        ).toBeVisible();
        expect(page.url()).toBe(conversationUrl);
        await expect(page.getByLabel("Escreva sua mensagem")).toHaveCount(0);
        await expect(
          page.getByRole("button", { name: "Enviar mensagem" }),
        ).toHaveCount(0);
      } finally {
        await thirdPartyContext.close();
      }
    },
  );

  e2e(
    "redireciona anônimo para o login",
    async ({ buyerContext, publicContext }, testInfo) => {
      const conversationUrl = await openConversationAsBuyer(
        buyerContext,
        testInfo.parallelIndex,
      );

      const page = await publicContext.newPage();
      await page.goto(conversationUrl);
      await expect(page).toHaveURL(/\/login(?:\?|$)/);
    },
  );
});
