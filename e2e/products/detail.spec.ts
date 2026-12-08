import { expect } from "@playwright/test";

import { e2e, e2eNamespace } from "../fixtures";

function ns(parallelIndex: number): string {
  return e2eNamespace(parallelIndex);
}

function categorySlug(namespace: string): string {
  return `e2e-${namespace.replace(/_/g, "-")}`;
}

e2e.describe("detalhe de produto", () => {
  e2e("renderiza anúncio, CTA por estado e relacionados", async ({ publicContext, buyerContext }, testInfo) => {
    const namespace = ns(testInfo.parallelIndex);
    const mainTitle = `E2E product ${namespace}`;
    const relatedTitle = `E2E related ${namespace}`;

    // Anonymous view: detail renders core info and login CTA preserves next.
    const page = await publicContext.newPage();
    // Scope by namespaced category so the seeded product is not displaced by other E2E runs.
    await page.goto(`/products?category=${encodeURIComponent(categorySlug(namespace))}&q=${encodeURIComponent(mainTitle)}`);
    await page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` }).first().click();
    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);

    await expect(page.getByRole("heading", { name: mainTitle, level: 1 })).toBeVisible();
    await expect(page.getByText("Deterministic E2E fixture")).toBeVisible();
    await expect(page.getByText(/R\$\s?10,00/).first()).toBeVisible();
    const sellerSection = page.locator('section[aria-labelledby="seller-title"]');
    await expect(sellerSection.getByRole("link", { name: `E2E Seller ${namespace}` })).toBeVisible();

    const loginCta = page.getByRole("link", { name: "Entrar para conversar" });
    await expect(loginCta).toBeVisible();
    const href = await loginCta.getAttribute("href");
    expect(href).toContain("/login?next=");
    expect(decodeURIComponent(href ?? "")).toContain("/products/");

    // Related products/navigation.
    await expect(page.getByRole("heading", { name: "Anúncios relacionados" })).toBeVisible();
    const relatedLink = page.getByRole("link", { name: `Ver detalhes de ${relatedTitle}` }).first();
    await expect(relatedLink).toBeVisible();
    await relatedLink.click();
    await expect(page.getByRole("heading", { name: relatedTitle, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);

    // Authenticated non-owner view: contact CTA is available.
    const buyerPage = await buyerContext.newPage();
    await buyerPage.goto(`/products?q=${encodeURIComponent(mainTitle)}`);
    await buyerPage.getByRole("link", { name: `Ver detalhes de ${mainTitle}` }).first().click();
    await expect(buyerPage.getByRole("heading", { name: mainTitle, level: 1 })).toBeVisible();
    await expect(buyerPage.getByRole("button", { name: "Conversar com o vendedor" })).toBeVisible();
  });

  e2e("mostra not-found para produto inválido/inexistente", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/products/not-a-uuid");
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();

    await page.goto("/products/00000000-0000-4000-8000-000000000000");
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  });
});
