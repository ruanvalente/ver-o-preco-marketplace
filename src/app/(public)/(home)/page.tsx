import type { Metadata } from "next"
import { connection } from "next/server"

import { getFavoriteProductIds } from "@/features/favorites/services/favorites.service"
import { MarketplaceHome } from "@/features/products/components/home/marketplace-home"
import { PopularCategories } from "@/features/products/components/home/popular-categories"
import { RecentListings } from "@/features/products/components/home/recent-listings"
import { ProductErrorState } from "@/features/products/components/product-error-state"
import {
  getActiveProductCount,
  getProductCategories,
  getRecentProducts,
} from "@/features/products/services/products.service"
import { mapCategorySummaryToCategory } from "@/features/products/utils/catalog-options"

export const metadata: Metadata = {
  title: "Ver-o-Preço — Compre e venda perto de você no Pará",
  description:
    "Encontre produtos perto de você no Pará e venda o que não usa. Anúncios de gente da sua região, negociação direta e chat seguro no Ver-o-Preço.",
  openGraph: {
    title: "Ver-o-Preço — Compre e venda perto de você no Pará",
    description:
      "Marketplace regional do Pará com anúncios perto de você, negociação direta e chat seguro.",
    locale: "pt_BR",
    siteName: "Ver-o-Preço",
    type: "website",
    images: ["/og-image.png"],
  },
}

async function CategoriesSection() {
  const result = await getProductCategories()

  if (!result.ok) {
    return <ProductErrorState message={result.error} retryHref="/" />
  }

  return (
    <PopularCategories
      categories={result.data.map(mapCategorySummaryToCategory)}
    />
  )
}

async function RecentListingsSection() {
  await connection()
  const [productsResult, countResult] = await Promise.all([
    getRecentProducts(8),
    getActiveProductCount(),
  ])

  if (!productsResult.ok) {
    return <ProductErrorState message={productsResult.error} retryHref="/" />
  }

  const favoriteIdsResult = await getFavoriteProductIds(
    productsResult.data.map((product) => product.id),
  )

  return (
    <RecentListings
      products={productsResult.data}
      total={countResult.ok ? countResult.data : productsResult.data.length}
      favoriteProductIds={favoriteIdsResult.ok ? favoriteIdsResult.data : []}
    />
  )
}

export default function Home() {
  return (
    <MarketplaceHome
      categoriesSection={<CategoriesSection />}
      recentListingsSection={<RecentListingsSection />}
    />
  )
}
