import { expect } from "@playwright/test";

import { e2e } from "../fixtures";
import {
  fillListingForm,
  uniqueListingTitle,
  uploadListingImage,
} from "./helpers";

e2e.describe("criar anúncio", () => {
  e2e("publica um anúncio com imagem", async ({ sellerContext }, testInfo) => {
    const page = await sellerContext.newPage();
    const title = uniqueListingTitle();

    await fillListingForm(page, testInfo.parallelIndex, {
      title,
      description: "Anúncio criado pelo teste E2E.",
      price: "150,00",
      city: "Belém",
    });
    await uploadListingImage(page, testInfo.parallelIndex);
    await page.getByRole("button", { name: "Publicar anúncio" }).click();

    await expect(page).toHaveURL(/\/listings\?created=published$/);
    await expect(
      page.getByText("Anúncio publicado! Ele já aparece no marketplace."),
    ).toBeVisible();
    const listing = page.getByRole("article").filter({ hasText: title });
    await expect(listing.getByText("Publicado", { exact: true })).toBeVisible();
  });

  e2e("salva um anúncio como rascunho", async ({ sellerContext }, testInfo) => {
    const page = await sellerContext.newPage();
    const title = uniqueListingTitle();

    await fillListingForm(page, testInfo.parallelIndex, {
      title,
      description: "Rascunho criado pelo teste E2E.",
      price: "89,90",
      city: "Belém",
    });
    await uploadListingImage(page, testInfo.parallelIndex);
    await page.getByRole("button", { name: "Salvar rascunho" }).click();

    await expect(page).toHaveURL(/\/listings\?created=draft$/);
    await expect(
      page.getByText("Rascunho salvo. Você pode publicá-lo quando quiser."),
    ).toBeVisible();
    const listing = page.getByRole("article").filter({ hasText: title });
    await expect(listing.getByText("Rascunho", { exact: true })).toBeVisible();
  });

  e2e("rejeita publicar sem imagem", async ({ sellerContext }, testInfo) => {
    const page = await sellerContext.newPage();

    await fillListingForm(page, testInfo.parallelIndex, {
      title: uniqueListingTitle(),
      description: "Anúncio sem imagem.",
      price: "150,00",
      city: "Belém",
    });
    await page.getByRole("button", { name: "Publicar anúncio" }).click();

    await expect(
      page.getByText("Adicione pelo menos uma imagem para publicar o anúncio."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/listings\/new$/);
  });

  e2e(
    "rejeita título com menos de 3 caracteres",
    async ({ sellerContext }, testInfo) => {
      const page = await sellerContext.newPage();

      await fillListingForm(page, testInfo.parallelIndex, {
        title: "Ab",
        description: "Título curto demais.",
        price: "150,00",
        city: "Belém",
      });
      await uploadListingImage(page, testInfo.parallelIndex);
      await page.getByRole("button", { name: "Publicar anúncio" }).click();

      await expect(
        page.getByText("O título deve ter pelo menos 3 caracteres."),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/listings\/new$/);
    },
  );
});
