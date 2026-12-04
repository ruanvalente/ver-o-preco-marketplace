import { expect, test } from "@playwright/test";

/**
 * Sheets do marketplace (issue #123, critérios UX-K1–K10).
 *
 * T-K1: menu mobile do marketplace — o Sheet prende o foco enquanto aberto
 * e o devolve ao fechar. T-K2: drawer de filtros do catálogo, idem.
 * Replica o padrão de `e2e/landing/mobile-nav.spec.ts`, sem alterá-lo.
 */

test.use({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});

test("T-K1: menu do marketplace prende o foco e o devolve ao fechar", async ({
  page,
}) => {
  await page.goto("/products");

  const trigger = page.getByRole("button", {
    name: "Abrir menu de navegação",
  });
  await expect(trigger).toBeVisible();

  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Ver-o-Preço" });
  await expect(dialog).toBeVisible();

  // O Radix esconde o conteúdo fora do portal para leitores de tela.
  const outsideHidden = await page
    .locator("header")
    .first()
    .evaluate((node) => {
      let current: Element | null = node;
      while (current) {
        if (current.getAttribute("aria-hidden") === "true") {
          return true;
        }
        current = current.parentElement;
      }
      return false;
    });
  expect(outsideHidden).toBe(true);

  // O foco circula dentro do diálogo em ambas as direções.
  const focusInsideDialog = () =>
    page.evaluate(() => {
      const active = document.activeElement;
      const openDialog = document.querySelector('[role="dialog"]');
      return Boolean(active && openDialog && openDialog.contains(active));
    });

  await dialog.getByRole("button", { name: "Fechar menu" }).focus();
  for (let index = 0; index < 20; index += 1) {
    await page.keyboard.press("Tab");
    expect(await focusInsideDialog()).toBe(true);
  }
  for (let index = 0; index < 20; index += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await focusInsideDialog()).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("T-K2: filtros do catálogo prendem o foco e o devolvem ao fechar", async ({
  page,
}) => {
  await page.goto("/products");

  const trigger = page.getByRole("button", { name: "Filtros" });
  await expect(trigger).toBeVisible();

  const triggerBox = await trigger.boundingBox();
  expect(triggerBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Filtros" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText(
      "Refine os anúncios por categoria, condição, preço e localização.",
    ),
  ).toBeVisible();

  // O foco circula dentro do diálogo em ambas as direções.
  const focusInsideDialog = () =>
    page.evaluate(() => {
      const active = document.activeElement;
      const openDialog = document.querySelector('[role="dialog"]');
      return Boolean(active && openDialog && openDialog.contains(active));
    });

  await dialog.getByRole("button", { name: "Fechar" }).focus();
  for (let index = 0; index < 25; index += 1) {
    await page.keyboard.press("Tab");
    expect(await focusInsideDialog()).toBe(true);
  }
  for (let index = 0; index < 25; index += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await focusInsideDialog()).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
