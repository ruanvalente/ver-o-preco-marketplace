import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import {
  ProductDetailContent,
  generateMetadata,
} from "@/app/(public)/products/[id]/page"
import { getCurrentUser } from "@/features/auth/services/session.service"
import { getProductById, getRelatedProducts } from "../services/products.service"
import { productDetailFixture } from "./fixtures"

vi.mock("../services/products.service", () => ({
  getProductById: vi.fn(),
  getRelatedProducts: vi.fn(),
}))

vi.mock("@/features/auth/services/session.service", () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock("@/features/favorites/services/favorites.service", () => ({
  getFavoriteProductIds: vi.fn(async () => ({ ok: true, data: [] })),
}))

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>()
  return { ...actual, connection: vi.fn() }
})

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>()
  return { ...actual, useRouter: () => ({ push: vi.fn() }) }
})

vi.mock("@/features/favorites/services/favorites.actions", () => ({
  setFavoriteAction: vi.fn(async () => ({ ok: true })),
}))

const mockedGetProductById = vi.mocked(getProductById)
const mockedGetRelatedProducts = vi.mocked(getRelatedProducts)
const mockedGetCurrentUser = vi.mocked(getCurrentUser)

const params = Promise.resolve({ id: productDetailFixture.id })

describe("ProductDetailPage metadata", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://veropreco.exemplo.com")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("gera título e descrição a partir do anúncio ativo", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: productDetailFixture,
    })

    const metadata = await generateMetadata({ params })

    expect(metadata.title).toBe(
      "iPhone 15 Pro 256GB Titânio Natural — Ver-o-Preço",
    )
    expect(metadata.description).toBe(
      "iPhone 15 Pro 256GB Titânio Natural por R$ 4.500 em Belém - Nazaré. Negocie pelo chat do Ver-o-Preço.",
    )
    expect(metadata.openGraph).toEqual(
      expect.objectContaining({
        title: "iPhone 15 Pro 256GB Titânio Natural — Ver-o-Preço",
        locale: "pt_BR",
        siteName: "Ver-o-Preço",
        type: "website",
      }),
    )
  })

  it("não emite og:image nem twitter:image para anúncio ativo sem imagem pública utilizável", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: productDetailFixture,
    })

    const metadata = await generateMetadata({ params })

    expect(metadata.openGraph?.images).toBeUndefined()
    expect(metadata.twitter).toEqual(
      expect.objectContaining({ card: "summary" }),
    )
    expect(metadata.twitter?.images).toBeUndefined()
    expect(JSON.stringify(metadata)).not.toContain("og-image.png")
    expect(JSON.stringify(metadata)).not.toContain("/api/listing-images")
    expect(metadata.alternates?.canonical).toBe(
      "https://veropreco.exemplo.com/products/11111111-1111-4111-8111-111111111111",
    )
    expect(metadata.openGraph?.url).toBe(
      "https://veropreco.exemplo.com/products/11111111-1111-4111-8111-111111111111",
    )
  })

  it("não emite og:image quando o anúncio não tem imagens", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: {
        ...productDetailFixture,
        image: null,
        images: [],
      },
    })

    const metadata = await generateMetadata({ params })

    expect(metadata.openGraph?.images).toBeUndefined()
    expect(metadata.twitter).toEqual(
      expect.objectContaining({ card: "summary" }),
    )
    expect(JSON.stringify(metadata)).not.toContain("og-image.png")
  })

  it("emite JSON-LD sem image para o anúncio ativo", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: productDetailFixture,
    })
    mockedGetRelatedProducts.mockResolvedValue({ ok: true, data: [] })
    mockedGetCurrentUser.mockResolvedValue(null)

    render(await ProductDetailContent({ params }))

    await screen.findByRole("heading", {
      level: 1,
      name: productDetailFixture.title,
    })

    const script = document.querySelector('script[type="application/ld+json"]')

    expect(script).not.toBeNull()
    const jsonLd = JSON.parse(script?.textContent ?? "")

    expect(jsonLd).not.toHaveProperty("image")
    expect(JSON.stringify(jsonLd)).not.toContain("og-image.png")
  })

  it("usa um título de não encontrado para anúncios inexistentes ou inativos", async () => {
    mockedGetProductById.mockResolvedValue({ ok: true, data: null })

    await expect(generateMetadata({ params })).resolves.toEqual({
      title: "Anúncio não encontrado — Ver-o-Preço",
      robots: { index: false, follow: false },
    })
  })

  it("usa um título seguro quando a consulta falha", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: false,
      error: "Não foi possível carregar este anúncio.",
    })

    await expect(generateMetadata({ params })).resolves.toEqual({
      title: "Anúncio indisponível — Ver-o-Preço",
      robots: { index: false, follow: false },
    })
  })
})
