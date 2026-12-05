import { expect } from "@playwright/test";

import { e2e } from "../fixtures";
import { isListingImageUpload, uploadListingImage } from "./helpers";

e2e.describe("upload de imagens do anúncio", () => {
  e2e(
    "mostra a prévia e marca a primeira imagem como principal",
    async ({ sellerContext }, testInfo) => {
      const page = await sellerContext.newPage();
      const images = page.locator(
        'section[aria-labelledby="listing-images-heading"]',
      );

      await page.goto("/listings/new");
      await uploadListingImage(page, testInfo.parallelIndex);

      await expect(
        page.getByRole("img", { name: "Imagem 1" }),
      ).toBeVisible();
      await expect(
        images
          .locator("li")
          .first()
          .locator("span", { hasText: "Principal" }),
      ).toBeVisible();
    },
  );

  e2e(
    "só libera a seleção após carregar o JavaScript do formulário",
    async ({ sellerContext }, testInfo) => {
      const page = await sellerContext.newPage();
      const scripts = Promise.withResolvers<void>();
      await page.route(/\/_next\/static\/.*\.js(?:\?.*)?$/, async (route) => {
        await scripts.promise;
        await route.continue();
      });

      try {
        await page.goto("/listings/new", { waitUntil: "commit" });
        await expect(page.locator("#images")).toBeDisabled();
        await expect(
          page.getByText("Preparando seleção de imagens…"),
        ).toBeVisible();
      } finally {
        scripts.resolve();
      }

      await uploadListingImage(page, testInfo.parallelIndex);
    },
  );

  e2e("permite trocar a imagem principal", async ({ sellerContext }, testInfo) => {
    const page = await sellerContext.newPage();
    const images = page.locator(
      'section[aria-labelledby="listing-images-heading"]',
    );

    await page.goto("/listings/new");
    await uploadListingImage(page, testInfo.parallelIndex);
    await uploadListingImage(page, testInfo.parallelIndex);

    await images
      .getByRole("button", { name: "Definir Imagem 2 como imagem principal" })
      .click();

    await expect(
      images
        .locator("li")
        .nth(1)
        .locator("span", { hasText: "Principal" }),
    ).toBeVisible();
    await expect(
      images
        .locator("li")
        .first()
        .locator("span", { hasText: "Principal" }),
    ).toHaveCount(0);
  });

  e2e("remove uma imagem", async ({ sellerContext }, testInfo) => {
    const page = await sellerContext.newPage();
    const images = page.locator(
      'section[aria-labelledby="listing-images-heading"]',
    );

    await page.goto("/listings/new");
    await uploadListingImage(page, testInfo.parallelIndex);
    await images
      .getByRole("button", { name: "Remover Imagem 1" })
      .click();

    await expect(images.locator("li")).toHaveCount(0);
    await expect(images.getByText("Adicionar imagens")).toBeVisible();
  });

  e2e("rejeita arquivo com formato inválido", async ({ sellerContext }) => {
    const page = await sellerContext.newPage();
    const images = page.locator(
      'section[aria-labelledby="listing-images-heading"]',
    );

    await page.goto("/listings/new");
    const picker = page.locator("#images");
    await expect(picker).toBeEnabled();
    let uploadRequests = 0;
    page.on("request", (request) => {
      if (isListingImageUpload(request)) uploadRequests++;
    });
    await picker.setInputFiles({
      name: "nota.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("isto não é uma imagem"),
    });

    await expect(
      page.getByText("Formato não suportado. Use JPG, PNG ou WebP."),
    ).toBeVisible();
    await expect(images.locator("li")).toHaveCount(0);
    expect(uploadRequests).toBe(0);
  });
});
