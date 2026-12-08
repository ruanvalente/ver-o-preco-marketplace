import { expect } from "@playwright/test";

import { e2e } from "../fixtures";
import { e2ePassword } from "../e2e-password";
import { expectNoRawSupabaseError } from "./helpers";

function buyerEmail(parallelIndex: number): string {
  const run = process.env.E2E_RUN_ID ?? "local";
  const worker = process.env.E2E_WORKER_ID ?? "0";
  return `e2e_${run}_${worker}_${parallelIndex}.buyer@example.test`;
}

e2e.describe("sessão e rotas protegidas", () => {
  e2e("redireciona visitante para login com next seguro e retorna após login", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();

    await page.goto("/favorites");
    await page.waitForURL(/\/login\?next=/, { timeout: 20_000 });
    const loginUrl = new URL(page.url());
    expect(loginUrl.pathname).toBe("/login");
    expect(loginUrl.searchParams.get("next")).toBe("/favorites");

    await page.getByLabel("E-mail").fill(buyerEmail(testInfo.parallelIndex));
    await page.getByLabel("Senha", { exact: true }).fill(e2ePassword());
    await page.getByRole("button", { name: "Entrar na conta" }).click();

    await expect(page).toHaveURL(/\/favorites(?:\?.*)?$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Meus favoritos" })).toBeVisible({ timeout: 20_000 });
    await expectNoRawSupabaseError(page);
  });

  e2e("redireciona visitante em rotas protegidas para login", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/messages");
    await expect(page).toHaveURL(/\/login\?next=%2Fmessages$/);

    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);
  });

  e2e("faz logout e exige login para acessar rota protegida", async ({ buyerContext }) => {
    const page = await buyerContext.newPage();

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: /Olá,/i })).toBeVisible({ timeout: 20_000 });

    await page.getByRole("button", { name: /Menu da conta de/i }).first().click();
    // Logout is a form submit button rendered inside the account menu.
    await page.locator('form[action] button[type="submit"]', { hasText: "Sair" }).click();

    await expect(page).toHaveURL(/\/(?:\?.*)?$/, { timeout: 20_000 });
    await expect(page.getByRole("link", { name: "Entrar" }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Menu da conta de/i })).toHaveCount(0);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await expect(page.getByRole("heading", { name: /Entrar/i }).first()).toBeVisible();
  });
});
