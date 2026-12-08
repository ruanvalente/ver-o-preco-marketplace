import { expect } from "@playwright/test";

import { e2e, e2eNamespace } from "../fixtures";

function ns(parallelIndex: number): string {
  return e2eNamespace(parallelIndex);
}

e2e.describe("catálogo de produtos", () => {
  e2e("renderiza cards e sincroniza busca/filtros na URL", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();
    const namespace = ns(testInfo.parallelIndex);
    const mainTitle = `E2E product ${namespace}`;
    const relatedTitle = `E2E related ${namespace}`;
    const altTitle = `E2E alt ${namespace}`;
    const categorySlug = `e2e-${namespace.replace(/_/g, "-")}`;
    const altCategorySlug = `e2e-alt-${namespace.replace(/_/g, "-")}`;

    // Scope by namespaced category to avoid displacement from other parallel E2E runs.
    await page.goto(`/products?category=${encodeURIComponent(categorySlug)}`);
    await expect(page.getByRole("heading", { name: "Explorar produtos" })).toBeVisible();
    await expect(page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` }).first()).toBeVisible();

    // Search by q updates URL and results.
    await page.goto(`/products?q=${encodeURIComponent(relatedTitle)}`);
    await expect(page).toHaveURL(/q=E2E(\+|%20)related/);
    await expect(page.getByRole("link", { name: `Ver detalhes de ${relatedTitle}` }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` })).toHaveCount(0);

    // Filters (category/condition/price/location/sort) update URL and results.
    await page.goto(
      `/products?category=${encodeURIComponent(altCategorySlug)}&condition=like_new&minPrice=90&maxPrice=120&location=castanhal&sort=price_desc`,
    );
    await expect(page).toHaveURL(/category=e2e-alt-/);
    await expect(page).toHaveURL(/condition=like_new/);
    await expect(page).toHaveURL(/minPrice=90/);
    await expect(page).toHaveURL(/maxPrice=120/);
    await expect(page).toHaveURL(/location=castanhal/);
    await expect(page).toHaveURL(/sort=price_desc/);
    await expect(page.getByRole("link", { name: `Ver detalhes de ${altTitle}` }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` })).toHaveCount(0);

    // Category filter on main category keeps seeded main/related visible.
    await page.goto(`/products?category=${encodeURIComponent(categorySlug)}&sort=price_asc`);
    await expect(page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: `Ver detalhes de ${relatedTitle}` }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: `Ver detalhes de ${altTitle}` })).toHaveCount(0);
  });

  e2e("preserva filtros na paginação e mostra estado vazio filtrado", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();
    const namespace = ns(testInfo.parallelIndex);
    const mainTitle = `E2E product ${namespace}`;
    const relatedTitle = `E2E related ${namespace}`;
    const categorySlug = `e2e-${namespace.replace(/_/g, "-")}`;

    // Pagination/limit preserves filters in URL.
    const firstPage = `/products?category=${encodeURIComponent(categorySlug)}&sort=price_asc&pageSize=1`;
    await page.goto(firstPage);
    await expect(page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` }).first()).toBeVisible();
    await page.getByRole("link", { name: "Próxima página" }).click();
    await expect(page).toHaveURL(new RegExp(`category=${categorySlug}`));
    await expect(page).toHaveURL(/sort=price_asc/);
    await expect(page).toHaveURL(/pageSize=1/);
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByRole("navigation", { name: "Paginação do catálogo" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Página anterior" })).toBeVisible();
    // With price asc and two items (10,25), page 2 should show the 25 BRL related item.
    await expect(page.getByRole("link", { name: `Ver detalhes de ${relatedTitle}` }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: `Ver detalhes de ${mainTitle}` })).toHaveCount(0);

    // Use a price above the fixtures instead of relying on fuzzy search to return no matches.
    await page.goto(`/products?category=${encodeURIComponent(categorySlug)}&minPrice=1000000`);
    const emptyHeading = page.getByRole("heading", { name: "Nenhum anúncio encontrado" });
    await expect(emptyHeading).toBeVisible();
    await expect(emptyHeading.locator("..").getByRole("link", { name: "Limpar filtros" })).toHaveAttribute("href", "/products");
  });
});
