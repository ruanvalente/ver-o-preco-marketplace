import { expect } from "@playwright/test";

import { e2e } from "../fixtures";

e2e.describe("recuperação de acesso", () => {
  e2e("orienta o usuário e leva ao fluxo de esqueci minha senha", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/access-recovery");
    await expect(
      page.getByRole("heading", { name: "Recuperação de Acesso" }),
    ).toBeVisible();
    await expect(page.getByText(/Nesta etapa, você informa o e-mail cadastrado/i)).toBeVisible();

    await page.getByRole("link", { name: "Enviar link de recuperação" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole("heading", { name: "Esqueci minha senha" })).toBeVisible();
  });
});
