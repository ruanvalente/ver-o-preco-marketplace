import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import CookiesPage from "@/app/(public)/cookies/page";
import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";

describe("páginas legais provisórias", () => {
  it.each([
    ["Política de Privacidade", PrivacyPage],
    ["Termos de Uso", TermsPage],
    ["Política de Cookies", CookiesPage],
  ])("%s informa que está em elaboração e volta para a home", (title, Page) => {
    render(<Page />);

    expect(
      screen.getByRole("heading", { level: 1, name: title }),
    ).toBeInTheDocument();
    expect(screen.getByText(/em elaboração/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para a página inicial" }),
    ).toHaveAttribute("href", "/");
  });
});
