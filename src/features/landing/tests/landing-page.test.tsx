import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { LandingPage } from "../components/landing-page";
import { landingNavItems } from "../data/landing-content";

describe("LandingPage", () => {
  it("apresenta as seções principais com headings semânticos", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Vender e comprar localmente costumava ser complicado",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Construído com tecnologia de classe mundial",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Simples do primeiro clique até a entrega",
      }),
    ).toBeInTheDocument();
  });

  it("oferece navegação por âncoras e CTAs de cadastro", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("navigation", { name: "Navegação principal" }),
    ).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(nav.querySelector('a[href="#como-funciona"]')).not.toBeNull();

    const signupLinks = screen.getAllByRole("link", {
      name: /Quero anunciar/i,
    });
    expect(signupLinks.length).toBeGreaterThan(0);
    expect(signupLinks[0]).toHaveAttribute("href", "/register");
  });

  it("expõe landmarks, título principal e seções adicionais", () => {
    render(<LandingPage />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Compre e venda perto de você, sem comissão sobre a venda.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Uma praça digital moderna, justa e 100% focada no comércio local",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Segurança de dados e negociações conscientes",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Pronto para fazer renda extra ou encontrar sua próxima oportunidade?",
      }),
    ).toBeInTheDocument();
  });

  it("repete o CTA de cadastro em diferentes pontos da página", () => {
    render(<LandingPage />);

    const ctas = screen.getAllByRole("link", { name: /Quero anunciar/i });
    expect(ctas.length).toBeGreaterThan(1);
    for (const cta of ctas) {
      expect(cta).toHaveAttribute("href", "/register");
    }

    for (const link of screen.getAllByRole("link", {
      name: "Anunciar produto",
    })) {
      expect(link).toHaveAttribute("href", "/register");
    }
  });

  it("mantém o menu mobile disponível e os links legais no rodapé", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("button", { name: "Abrir menu de navegação" }),
    ).toBeInTheDocument();

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Privacidade" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(
      within(footer).getByRole("link", { name: "Termos de uso" }),
    ).toHaveAttribute("href", "/terms");
    expect(
      within(footer).getByRole("link", { name: "Política de cookies" }),
    ).toHaveAttribute("href", "/cookies");
  });

  it("vincula cada item da navegação a uma seção existente", () => {
    render(<LandingPage />);

    const nav = screen.getByRole("navigation", { name: "Navegação principal" });

    for (const item of landingNavItems) {
      expect(within(nav).getByRole("link", { name: item.label })).toHaveAttribute(
        "href",
        item.href,
      );
      expect(document.getElementById(item.href.slice(1))).not.toBeNull();
    }
  });

  it("oferece uma seção #polos com os municípios e sem status ou contagens inventados", () => {
    render(<LandingPage />);

    const polosSection = screen.getByRole("region", {
      name: "Comércio de vizinhança, município por município",
    });
    expect(polosSection).toHaveAttribute("id", "polos");
    expect(polosSection).toHaveTextContent("Polos no Pará");
    expect(
      within(polosSection).getByRole("heading", {
        level: 2,
        name: "Comércio de vizinhança, município por município",
      }),
    ).toBeInTheDocument();

    for (const city of [
      "Belém",
      "Ananindeua",
      "Castanhal",
      "Marituba",
      "Santarém",
      "Marabá",
    ]) {
      expect(
        within(polosSection).getByRole("heading", { level: 3, name: city }),
      ).toBeInTheDocument();
    }
    expect(within(polosSection).getAllByRole("listitem")).toHaveLength(6);

    expect(polosSection).not.toHaveTextContent(/Ativo|Em expansão/i);
    expect(polosSection).not.toHaveTextContent(/anúncios/i);
    expect(polosSection).not.toHaveTextContent(/\b\d+\b/);
  });

  it("resolve os links do rodapé para a seção de polos", () => {
    render(<LandingPage />);

    const footer = screen.getByRole("contentinfo");
    const polosLinks = within(footer).getAllByRole("link", {
      name: /^(Belém|Ananindeua|Castanhal|Santarém)$/,
    });
    expect(polosLinks).toHaveLength(4);
    for (const link of polosLinks) {
      expect(link).toHaveAttribute("href", "#polos");
    }
    expect(document.getElementById("polos")).not.toBeNull();
  });
});
