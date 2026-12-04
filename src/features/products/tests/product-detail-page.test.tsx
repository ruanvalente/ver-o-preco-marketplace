import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { generateMetadata } from "@/app/(public)/products/[id]/page"
import { getProductById } from "../services/products.service"
import { productDetailFixture } from "./fixtures"

vi.mock("../services/products.service", () => ({
  getProductById: vi.fn(),
  getRelatedProducts: vi.fn(),
}))

vi.mock("@/features/auth/services/session.service", () => ({
  getCurrentUser: vi.fn(),
}))

const mockedGetProductById = vi.mocked(getProductById)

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

  it("usa a URL pública do Storage como og:image do anúncio ativo", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: productDetailFixture,
    })

    const metadata = await generateMetadata({ params })

    expect(metadata.openGraph?.images).toEqual([
      "https://cdn.example.com/products/iphone.png",
    ])
    expect(metadata.twitter).toEqual(
      expect.objectContaining({
        card: "summary_large_image",
        images: ["https://cdn.example.com/products/iphone.png"],
      }),
    )
    expect(metadata.alternates?.canonical).toBe(
      "https://veropreco.exemplo.com/products/11111111-1111-4111-8111-111111111111",
    )
    expect(metadata.openGraph?.url).toBe(
      "https://veropreco.exemplo.com/products/11111111-1111-4111-8111-111111111111",
    )
    expect(JSON.stringify(metadata.openGraph?.images)).not.toContain(
      "/api/listing-images",
    )
  })

  it("usa a imagem de marca como og:image quando não há URL pública", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: {
        ...productDetailFixture,
        image: productDetailFixture.image
          ? { ...productDetailFixture.image, publicUrl: null }
          : null,
        images: productDetailFixture.images.map((image) => ({
          ...image,
          publicUrl: null,
        })),
      },
    })

    const metadata = await generateMetadata({ params })

    expect(metadata.openGraph?.images).toEqual(["/og-image.png"])
    expect(metadata.twitter).toEqual(
      expect.objectContaining({
        card: "summary_large_image",
        images: ["/og-image.png"],
      }),
    )
  })

  it("usa a imagem de marca como og:image quando o anúncio não tem imagens", async () => {
    mockedGetProductById.mockResolvedValue({
      ok: true,
      data: {
        ...productDetailFixture,
        image: null,
        images: [],
      },
    })

    const metadata = await generateMetadata({ params })

    expect(metadata.openGraph?.images).toEqual(["/og-image.png"])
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
