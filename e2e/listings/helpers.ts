import { expect, type Page } from "@playwright/test";

import { seedCategoryName, syntheticUpload } from "../fixtures";

export type ListingFormInput = {
  title: string;
  description: string;
  price: string;
  city: string;
};

export async function fillListingForm(
  page: Page,
  parallelIndex: number,
  input: ListingFormInput,
): Promise<void> {
  await page.goto("/listings/new");
  await page.getByLabel("Título").fill(input.title);
  await page.getByLabel("Descrição").fill(input.description);
  await page
    .locator("#categoryId")
    .selectOption({ label: seedCategoryName(parallelIndex) });
  await page.locator("#condition").selectOption("new");
  await page.getByLabel("Preço do anúncio").fill(input.price);
  await page.locator("#city").selectOption({ label: input.city });
}

export async function uploadListingImage(
  page: Page,
  parallelIndex: number,
): Promise<void> {
  await page.locator("#images").setInputFiles(syntheticUpload(parallelIndex));
  await expect(
    page.getByRole("button", { name: "Publicar anúncio" }),
  ).toBeEnabled({ timeout: 20_000 });
}

export function uniqueListingTitle(): string {
  return `E2E anúncio ${crypto.randomUUID().slice(0, 8)}`;
}
