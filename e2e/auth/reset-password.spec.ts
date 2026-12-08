import { expect } from "@playwright/test";

import { e2e } from "../fixtures";
import { e2ePassword } from "../e2e-password";
import { createConfirmedUser, expectNoRawSupabaseError, getRecoveryLinkFromLocalMail, uniqueEmail } from "./helpers";

e2e.describe("redefinição de senha", () => {
  e2e("redefine senha com link de recuperação local e permite novo login", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();
    const email = uniqueEmail("reset", testInfo.parallelIndex);
    await createConfirmedUser(page.request, email);

    await page.goto("/forgot-password");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Enviar link de recuperação" }).click();
    await expect(
      page.getByText(/Se este e-mail estiver cadastrado, enviaremos um link/i),
    ).toBeVisible({ timeout: 20_000 });

    const recoveryLink = await getRecoveryLinkFromLocalMail(page.request, email);
    await page.goto(recoveryLink);
    await expect(page).toHaveURL(/\/reset-password(?:\?.*)?$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Redefinir senha" })).toBeVisible();

    const newPassword = `${e2ePassword()}R1`;
    await page.getByLabel("Nova senha", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirmar nova senha", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Salvar nova senha" }).click();

    await expect(page).toHaveURL(/\/(dashboard|products)(?:\?.*)?$/, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Menu da conta de/i })).toBeVisible({ timeout: 20_000 });

    // Confirm the new password works in a clean session.
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Entrar na conta" }).click();
    await expect(page).toHaveURL(/\/(dashboard|products)(?:\?.*)?$/, { timeout: 20_000 });
    await expectNoRawSupabaseError(page);
  });

  e2e("mostra estado de link inválido/expirado sem sessão de recuperação", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/reset-password");
    await expect(
      page.getByText("O link de recuperação é inválido ou expirou. Solicite um novo link para continuar."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Solicitar novo link" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    await expectNoRawSupabaseError(page);
  });

  e2e("mostra aviso quando o callback recebe código inválido", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/auth/callback?code=invalid-code&next=%2Freset-password");
    await expect(page).toHaveURL(/\/forgot-password\?erro=link-invalido$/);
    await expect(
      page.getByText("O link que você usou é inválido ou expirou. Solicite um novo."),
    ).toBeVisible();
    await expectNoRawSupabaseError(page);
  });
});
