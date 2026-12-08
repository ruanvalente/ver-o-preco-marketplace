import { expect } from "@playwright/test";

import { e2e } from "../fixtures";
import { expectNoRawSupabaseError, uniqueEmail } from "./helpers";

async function fillRegisterForm(
  page: import("@playwright/test").Page,
  options: {
    name?: string;
    email?: string;
    municipality?: string;
    password?: string;
    passwordConfirmation?: string;
    acceptTerms?: boolean;
  },
) {
  if (options.name !== undefined) await page.getByLabel("Nome completo").fill(options.name);
  if (options.email !== undefined) {
    await page.getByLabel("E-mail", { exact: true }).fill(options.email);
  }
  if (options.municipality !== undefined) {
    await page.getByLabel("Município").selectOption({ label: options.municipality });
  }
  if (options.password !== undefined) {
    await page.getByLabel("Senha", { exact: true }).fill(options.password);
  }
  if (options.passwordConfirmation !== undefined) {
    await page.getByLabel("Confirmar senha", { exact: true }).fill(options.passwordConfirmation);
  }
  if (options.acceptTerms) {
    await page.getByLabel(/Li e aceito os Termos de Uso/).check();
  }
}

e2e.describe("cadastro", () => {
  e2e("cria conta e chega ao estado esperado do produto", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();
    const email = uniqueEmail("register", testInfo.parallelIndex);

    await page.goto("/register");
    await fillRegisterForm(page, {
      name: "Maria Silva",
      email,
      municipality: "Belém",
      password: "Senha123",
      passwordConfirmation: "Senha123",
      acceptTerms: true,
    });
    await page.getByRole("button", { name: "Criar minha conta" }).click();

    const confirmation = page.getByRole("heading", { name: "Confira seu e-mail" });
    const accountMenu = page.getByRole("button", { name: /Menu da conta de/i });
    const dashboard = page.getByRole("heading", { name: /Seu painel|Painel do vendedor/i });

    await expect(confirmation.or(accountMenu).or(dashboard)).toBeVisible({ timeout: 20_000 });

    if (await confirmation.isVisible()) {
      await expect(page.getByText(/Enviamos um link de confirmação/i)).toBeVisible();
      await expect(page.getByRole("link", { name: "Ir para entrar" })).toBeVisible();
    } else {
      await expect(page).toHaveURL(/\/(dashboard|products)(?:\?.*)?$/);
    }
    await expectNoRawSupabaseError(page);
  });

  e2e("mostra erros de validação no formulário", async ({ publicContext }) => {
    const page = await publicContext.newPage();

    await page.goto("/register");
    await fillRegisterForm(page, {
      name: "M",
      email: "email-invalido",
      municipality: "Belém",
      password: "abc",
      passwordConfirmation: "diferente",
      acceptTerms: false,
    });
    await page.getByRole("button", { name: "Criar minha conta" }).click();

    await expect(page).toHaveURL(/\/register(?:\?|$)/);
    await expect(page.getByText("O nome deve ter pelo menos 2 caracteres.")).toBeVisible();
    await expect(page.getByText("Informe um e-mail válido.")).toBeVisible();
    await expect(page.getByText("A senha deve ter pelo menos 8 caracteres.")).toBeVisible();
    await expect(page.getByText("As senhas não coincidem.")).toBeVisible();
    await expect(
      page.getByText("Você precisa aceitar os Termos de Uso e a Política de Privacidade."),
    ).toBeVisible();
    await expectNoRawSupabaseError(page);
  });

  e2e("mostra erro amigável quando o e-mail já existe", async ({ publicContext }, testInfo) => {
    const page = await publicContext.newPage();
    const run = process.env.E2E_RUN_ID ?? "local";
    const worker = `${process.env.E2E_WORKER_ID ?? "0"}_${testInfo.parallelIndex}`;
    const existingEmail = `e2e_${run}_${worker}.buyer@example.test`;

    await page.goto("/register");
    await fillRegisterForm(page, {
      name: "Usuário Existente",
      email: existingEmail,
      municipality: "Belém",
      password: "Senha123",
      passwordConfirmation: "Senha123",
      acceptTerms: true,
    });
    await page.getByRole("button", { name: "Criar minha conta" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: /Já existe uma conta com este e-mail|Não foi possível concluir/i }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/register(?:\?|$)/);
    await expectNoRawSupabaseError(page);
  });
});
