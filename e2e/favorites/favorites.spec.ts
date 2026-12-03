import { expect } from "@playwright/test";

import { e2e, namespacedEntity } from "../fixtures";

const password = "e2e-only-password";

function buyerEmail(): string {
  const run = process.env.E2E_RUN_ID ?? "local";
  const worker = process.env.E2E_WORKER_ID ?? "0";
  return `e2e_${run}_${worker}.buyer@example.test`;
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
    ).toBeVisible();
  });

  e2e("aceita login válido", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/login");
    await page.getByLabel("E-mail").fill(buyerEmail());
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar na conta" }).click();

    await expect(page).toHaveURL(/\/(dashboard|products)?(?:\?.*)?$/);
    // The account menu button is rendered on both desktop and mobile; the
    // favorites link lives inside the disclosure menu on small viewports.
    await expect(
      page.getByRole("button", { name: /Menu da conta de/i }),
    ).toBeVisible();
  });

  e2e("favorita, lista e desfavorita um produto", async ({ publicContext }) => {
    const page = await publicContext.newPage();
    const productTitle = `E2E product ${namespacedEntity("")}`.replace(/_$/, "");
    const product = page.getByRole("article").filter({ hasText: productTitle });

    const removeFavoriteIfPresent = async (): Promise<void> => {
      await page.goto("/products");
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
        ).toBeVisible();
      }
    };

    // The critical journey must prove that the UI login creates the session used
    // by the favorite action; storageState remains available for auxiliary tests.
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(buyerEmail());
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar na conta" }).click();
    await expect(page).toHaveURL(/\/(dashboard|products)?(?:\?.*)?$/);

    await page.goto("/favorites");
    await expect(
      page.getByRole("heading", { name: "Meus favoritos" }),
    ).toBeVisible();

    // The local seed is intentionally deterministic. Clean only this run's
    // namespaced product so repeated executions cannot inherit its favorite.
    await removeFavoriteIfPresent();

    try {
      const favorite = product.getByRole("button", {
        name: `Adicionar ${productTitle} aos favoritos`,
      });
      await favorite.click();
      await expect(
        product.getByRole("button", {
          name: `Remover ${productTitle} dos favoritos`,
        }),
      ).toBeVisible();

      await page.goto("/favorites");
      await expect(
        page.getByRole("heading", { name: "Meus favoritos" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: productTitle }),
      ).toBeVisible();

      await page
        .getByRole("button", {
          name: `Remover ${productTitle} dos favoritos`,
        })
        .click();
      await expect(page.getByRole("heading", { name: productTitle })).toHaveCount(0);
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
