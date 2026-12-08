import { expect } from "@playwright/test";

import { e2e } from "../fixtures";
import { expectNoRawSupabaseError } from "./helpers";

e2e.describe("recuperação de senha", () => {
  e2e("envia solicitação com mensagem neutra", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/forgot-password");
    await page.getByLabel("E-mail").fill("pessoa@example.test");
    await page.getByRole("button", { name: "Enviar link de recuperação" }).click();

    await expect(
      page.getByText(/Se este e-mail estiver cadastrado, enviaremos um link/i),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("link", { name: "Enviar para outro e-mail" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar para entrar" })).toBeVisible();
    await expectNoRawSupabaseError(page);
  });

  e2e("mostra validação para e-mail inválido", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/forgot-password");
    await page.getByLabel("E-mail").fill("invalido");
    await page.getByRole("button", { name: "Enviar link de recuperação" }).click();

    await expect(page).toHaveURL(/\/forgot-password(?:\?|$)/);
    await expect(page.getByText("Informe um e-mail válido.")).toBeVisible();
    await expectNoRawSupabaseError(page);
  });
});
