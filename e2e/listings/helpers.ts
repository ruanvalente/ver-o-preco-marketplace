import { expect, type Page, type Request } from "@playwright/test";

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

export function isListingImageUpload(request: Request): boolean {
  return (
    request.method() === "POST" &&
    new URL(request.url()).pathname === "/api/uploads/listings"
  );
}

export async function uploadListingImage(
  page: Page,
  parallelIndex: number,
): Promise<void> {
  const picker = page.locator("#images");
  const previews = page
    .getByRole("region", { name: "Imagens", exact: true })
    .getByRole("img", { name: /^Imagem \d+$/ });
  await expect(picker).toBeEnabled();
  const expectedCount = (await previews.count()) + 1;

  const [response] = await Promise.all([
    page.waitForResponse((result) => isListingImageUpload(result.request())),
    picker.setInputFiles(syntheticUpload(parallelIndex)),
  ]);
  expect(
    response.ok(),
    `Image upload returned HTTP ${response.status()}`,
  ).toBe(true);
  await expect(previews).toHaveCount(expectedCount);
  await expect(previews.last()).toBeVisible();
  // The preview can appear before upload state clears, so wait for the form.
  await expect(
    page.getByRole("button", { name: "Publicar anúncio" }),
  ).toBeEnabled();
}

export function uniqueListingTitle(): string {
  return `E2E anúncio ${crypto.randomUUID().slice(0, 8)}`;
}
