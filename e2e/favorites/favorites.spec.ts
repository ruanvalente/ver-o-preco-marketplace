import { expect } from "@playwright/test";

import { e2e, namespacedEntity } from "../fixtures";
import { e2ePassword } from "../e2e-password";

// Lazy on purpose: reading the password at module load would fail
// `playwright test --list` (and any other spec import) before the
// ephemeral stack is provisioned.
const password = () => e2ePassword();

function buyerEmail(parallelIndex: number): string {
  const run = process.env.E2E_RUN_ID ?? "local";
  const worker = process.env.E2E_WORKER_ID ?? "0";
  return `e2e_${run}_${worker}_${parallelIndex}.buyer@example.test`;
}

async function markLoginAttempt(page: import("@playwright/test").Page, worker: number, project: string) {
  if (process.env.E2E_AUTH_DIAGNOSTICS !== "1") return;
  const id = `w${worker}-${project === "mobile-chromium" ? "mobile" : "desktop"}-${crypto.randomUUID().slice(0, 8)}`;
  await page.evaluate((marker) => {
    const form = document.querySelector("form");
    if (!form) throw new Error("Login form missing");
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "e2eAuthMarker";
    input.value = marker;
    form.append(input);
  }, id);
  console.info(`[E2E auth] id=${id} stage=browser-submit worker=${worker}`);
  page.on("response", (response) => {
    if (response.request().method() === "POST" && new URL(response.url()).pathname === "/login") {
      console.info(`[E2E auth] id=${id} stage=browser-response http=${response.status()} worker=${worker}`);
    }
  });
}

e2e.describe("autenticação e favoritos", () => {
  e2e("rejeita credenciais inválidas", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/login");
    await page.getByLabel("E-mail").fill("invalid@example.test");
    await page.getByLabel("Senha", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Entrar na conta" }).click();

    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(
      page.getByRole("alert").filter({ hasText: "E-mail ou senha incorretos." }),
    ).toBeVisible({ timeout: 20_000 });
  });

  e2e("aceita login válido", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();

    await page.goto("/login");
    await page.getByLabel("E-mail").fill(buyerEmail(testInfo.parallelIndex));
    await page.getByLabel("Senha", { exact: true }).fill(password());
    await markLoginAttempt(page, testInfo.parallelIndex, testInfo.project.name);
    await page.getByRole("button", { name: "Entrar na conta" }).click();

    await expect(page).toHaveURL(/\/(dashboard|products)?(?:\?.*)?$/, { timeout: 20_000 });
    // The account menu button is rendered on both desktop and mobile; the
    // favorites link lives inside the disclosure menu on small viewports.
    await expect(
      page.getByRole("button", { name: /Menu da conta de/i }),
    ).toBeVisible({ timeout: 20_000 });
  });

  e2e("favorita, lista e desfavorita um produto", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();
    const productTitle = `E2E product ${namespacedEntity("", testInfo.parallelIndex)}`.replace(/_$/, "");
    const product = page.getByRole("article").filter({ hasText: productTitle });

    const removeFavoriteIfPresent = async (): Promise<void> => {
      // Scope by q to avoid displacement when other E2E namespaces seed extra products.
      await page.goto(`/products?q=${encodeURIComponent(productTitle)}`);
      await expect(product).toBeVisible();
      const remove = product.getByRole("button", {
        name: `Remover ${productTitle} dos favoritos`,
      });
      if (await remove.count()) {
        await remove.click();
        await expect(
          product.getByRole("button", {
            name: `Adicionar ${productTitle} aos favoritos`,
          }),
        ).toHaveAttribute("aria-busy", "false");
      }
    };

    // The critical journey must prove that the UI login creates the session used
    // by the favorite action; storageState remains available for auxiliary tests.
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(buyerEmail(testInfo.parallelIndex));
    await page.getByLabel("Senha", { exact: true }).fill(password());
    await markLoginAttempt(page, testInfo.parallelIndex, testInfo.project.name);
    await page.getByRole("button", { name: "Entrar na conta" }).click();
    await expect(page).toHaveURL(/\/(dashboard|products)?(?:\?.*)?$/, { timeout: 20_000 });

    await page.goto("/favorites");
    await expect(
      page.getByRole("heading", { name: "Meus favoritos" }),
    ).toBeVisible();

    // The local seed is intentionally deterministic. Clean only this run's
    // namespaced product so repeated executions cannot inherit its favorite.
    await removeFavoriteIfPresent();

    try {
      await page.goto(`/products?q=${encodeURIComponent(productTitle)}`);
      await expect(product).toBeVisible();
      const favorite = product.getByRole("button", {
        name: `Adicionar ${productTitle} aos favoritos`,
      });
      await favorite.click();
      await expect(
        product.getByRole("button", {
          name: `Remover ${productTitle} dos favoritos`,
        }),
      ).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });

      await page.goto("/favorites");
      await expect(
        page.getByRole("heading", { name: "Meus favoritos" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: productTitle }),
      ).toBeVisible({ timeout: 20_000 });

      await page
        .getByRole("button", {
          name: `Remover ${productTitle} dos favoritos`,
        })
        .click();
      await expect(page.getByRole("heading", { name: productTitle })).toHaveCount(0, { timeout: 20_000 });
      await expect(
        page.getByRole("heading", {
          name: /você ainda não adicionou favoritos/i,
        }),
      ).toBeVisible();
    } finally {
      await removeFavoriteIfPresent();
    }
  });
});
