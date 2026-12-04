import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { getFavoriteProductIds } from "@/features/favorites/services/favorites.service"
import { ProductsCatalog } from "@/features/products/components/catalog/products-catalog"
import { ProductsCatalogSkeleton } from "@/features/products/components/catalog/products-catalog-skeleton"
import { ProductErrorState } from "@/features/products/components/product-error-state"
import {
  getProductCategories,
  getProducts,
} from "@/features/products/services/products.service"
import {
  parseProductFilters,
  type RawSearchParams,
} from "@/features/products/utils/query"

export const metadata: Metadata = {
  title: "Explorar produtos — Ver-o-Preço",
  description:
    "Catálogo de produtos do Ver-o-Preço Marketplace no Pará. Busque por categoria, condição, preço e município para comprar e vender perto de você.",
  openGraph: {
    title: "Explorar produtos — Ver-o-Preço",
    description:
      "Catálogo de produtos do Ver-o-Preço Marketplace no Pará. Busque por categoria, condição, preço e município para comprar e vender perto de você.",
    locale: "pt_BR",
    siteName: "Ver-o-Preço",
    type: "website",
    images: ["/og-image.png"],
  },
}

type ProductsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * Resolves the catalog request once and hands the result to the view.
 * Favorite IDs are read here so products components stay independent of the
 * favorites service.
 */
export async function ProductsCatalogSection({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>
}) {
  await connection()
  const filters = parseProductFilters(await searchParams)

  const [categoriesResult, productsResult] = await Promise.all([
    getProductCategories(),
    getProducts(filters),
  ])

  if (!categoriesResult.ok) {
    return <ProductErrorState message={categoriesResult.error} />
  }

  if (!productsResult.ok) {
    return <ProductErrorState message={productsResult.error} />
  }

  const page = productsResult.data
  const favoriteIdsResult = await getFavoriteProductIds(
    page.items.map((product) => product.id),
  )

  return (
    <ProductsCatalog
      filters={filters}
      categories={categoriesResult.data}
      page={page}
      favoriteProductIds={favoriteIdsResult.ok ? favoriteIdsResult.data : []}
    />
  )
}

/**
 * Public product catalog.
 *
 * The header is static and part of the page shell. Results depend on
 * `searchParams` and are streamed inside their own Suspense boundary.
 */
export default function ProductsPage({ searchParams }: ProductsPageProps) {
  return (
    <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
      <header className="max-w-3xl">
        <h1 className="text-balance text-headline-lg-mobile font-bold tracking-tight text-foreground sm:text-headline-lg">
          Explorar produtos
        </h1>
        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
          Encontre o que você precisa perto de casa. Filtre por categoria,
          condição, preço e região para ver anúncios de todo o Pará.
        </p>
      </header>

      <div className="mt-8">
        <Suspense fallback={<ProductsCatalogSkeleton />}>
          <ProductsCatalogSection searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  )
}
