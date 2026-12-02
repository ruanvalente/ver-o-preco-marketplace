import { expect, test } from "@playwright/test";

const navLabels = [
  "Início",
  "Experiência",
  "Como funciona",
  "Segurança",
  "Suporte",
];

test.use({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});

test.beforeEach(async ({ page }) => {
  await page.goto("/about");
});

test("menu mobile abre, isola o conteúdo externo e retorna o foco ao fechar", async ({
  page,
}) => {
  const trigger = page.getByRole("button", {
    name: "Abrir menu de navegação",
  });
  await expect(trigger).toBeVisible();

  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Menu" });
  await expect(dialog).toBeVisible();

  // O Radix esconde o conteúdo fora do portal para leitores de tela.
  // Aplica em um ancestral do header, fora do portal do sheet.
  const outsideHidden = await page.locator("header").first().evaluate((node) => {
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

  const closeButton = dialog.getByRole("button", { name: "Fechar menu" });
  const links = [
    ...navLabels.map((label) =>
      dialog.getByRole("link", { name: label, exact: true }),
    ),
    dialog.getByRole("link", { name: "Entrar", exact: true }),
    dialog.getByRole("link", { name: "Anunciar produto", exact: true }),
  ];
  const focusable = [closeButton, ...links];

  await closeButton.focus();
  for (let index = 1; index < focusable.length; index += 1) {
    await page.keyboard.press("Tab");
    await expect(focusable[index]).toBeFocused();
  }

  // Cicla para o primeiro e, em direção reversa, para o último.
  await page.keyboard.press("Tab");
  await expect(closeButton).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(focusable[focusable.length - 1]).toBeFocused();

  const focusInsideDialog = await page.evaluate(() => {
    const active = document.activeElement;
    const openDialog = document.querySelector('[role="dialog"]');
    return Boolean(active && openDialog && openDialog.contains(active));
  });
  expect(focusInsideDialog).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("página pública não tem overflow horizontal e alvos de toque adequados", async ({
  page,
}) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const trigger = page.getByRole("button", {
    name: "Abrir menu de navegação",
  });
  const triggerBox = await trigger.boundingBox();
  expect(triggerBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Menu" });
  await expect(dialog).toBeVisible();

  const closeButton = dialog.getByRole("button", { name: "Fechar menu" });
  const closeBox = await closeButton.boundingBox();
  expect(closeBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  for (const name of ["Entrar", "Anunciar produto"]) {
    const box = await dialog
      .getByRole("link", { name, exact: true })
      .boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});
