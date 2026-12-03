import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import CookiesPage from "@/app/(public)/cookies/page";
import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";

describe("published legal pages", () => {
  it.each([
    ["Política de Privacidade", PrivacyPage],
    ["Termos de Uso", TermsPage],
    ["Política de Cookies", CookiesPage],
  ])("%s renders published content and returns to the home page", (title, Page) => {
    render(<Page />);

    expect(
      screen.getByRole("heading", { level: 1, name: title }),
    ).toBeInTheDocument();

    // The placeholder message is no longer displayed
    expect(screen.queryByText(/em elaboração/i)).not.toBeInTheDocument();

    // Return link to the home page
    expect(
      screen.getByRole("link", { name: "Voltar para a página inicial" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByText(/Última atualização:/i)).toBeInTheDocument();
  });

  it("privacy page displays key LGPD sections", () => {
    render(<PrivacyPage />);

    expect(screen.getByText(/quem somos/i)).toBeInTheDocument();
    expect(screen.getByText(/dados que coletamos/i)).toBeInTheDocument();
    expect(screen.getByText(/seus direitos \(lgpd\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/não vendemos seus dados pessoais a terceiros/i),
    ).toBeInTheDocument();
  });

  it("terms page displays the zero-fee promise", () => {
    render(<TermsPage />);

    expect(screen.getByText(/não cobra comissão sobre a venda/i)).toBeInTheDocument();
    expect(screen.getByText(/taxa zero/i)).toBeInTheDocument();
  });

  it("cookies page explains essential cookies", () => {
    render(<CookiesPage />);

    expect(screen.getByText(/cookies que usamos/i)).toBeInTheDocument();
    expect(
      screen.getByText(/^Essenciais:$/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/não usamos cookies de rastreamento publicitário de terceiros/i)).toBeInTheDocument();
  });

  it("landing footer links point to existing public pages", async () => {
    const { LandingPage } = await import(
      "@/features/landing/components/landing-page"
    );
    render(<LandingPage />);

    const footer = screen.getByRole("contentinfo");
    expect(
      within(footer).getByRole("link", { name: "Privacidade" }),
    ).toHaveAttribute("href", "/privacy");
    expect(
      within(footer).getByRole("link", { name: "Termos de uso" }),
    ).toHaveAttribute("href", "/terms");
    expect(
      within(footer).getByRole("link", { name: "Política de cookies" }),
    ).toHaveAttribute("href", "/cookies");
  });
});
