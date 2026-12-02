import { render, screen, within } from "@testing-library/react"
import { createElement } from "react"
import { describe, expect, it } from "vitest"

import { HeroSearchBar } from "../components/home/hero-search-bar"
import { categoryNavigationItems } from "../data/category-navigation"
import { marketplacePolos } from "../data/marketplace-content"
import { LOCATION_OPTIONS } from "../utils/catalog-options"

const SEEDED_CATEGORY_SLUGS = [
  "celulares",
  "eletronicos",
  "informatica",
  "casa-moveis",
  "veiculos",
  "moda",
  "games",
  "esportes",
]

describe("categoryNavigationItems", () => {
  it("inclui games logo após moda", () => {
    const ids = categoryNavigationItems.map((item) => item.id)

    expect(ids.indexOf("games")).toBe(ids.indexOf("moda") + 1)
    expect(categoryNavigationItems.find((item) => item.id === "games")).toEqual({
      id: "games",
      label: "Games",
      href: "/products?category=games",
    })
  })

  it("contém todas as categorias semeadas", () => {
    const ids = categoryNavigationItems.map((item) => item.id)

    for (const slug of SEEDED_CATEGORY_SLUGS) {
      expect(ids).toContain(slug)
    }
  })
})

describe("HeroSearchBar", () => {
  it("oferece todas as categorias semeadas na busca principal", () => {
    render(createElement(HeroSearchBar))

    const options = within(
      screen.getByRole("combobox", { name: "Categoria" }),
    ).getAllByRole("option")
    const values = options.map((option) => option.getAttribute("value"))

    for (const slug of SEEDED_CATEGORY_SLUGS) {
      expect(values).toContain(slug)
    }
  })
})

describe("marketplacePolos", () => {
  it("deriva valores e rótulos de uma única fonte", () => {
    expect(marketplacePolos).toEqual(
      LOCATION_OPTIONS.map(({ value, label }) => ({ value, label })),
    )
  })
})
