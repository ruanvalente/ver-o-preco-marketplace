import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"
import { ArrowLeft } from "lucide-react"

import { ProductDetailSkeleton } from "@/features/products/components/detail/product-detail-skeleton"
import { ProductDetailView } from "@/features/products/components/detail/product-detail-view"
import { ProductErrorState } from "@/features/products/components/product-error-state"
import {
  getProductById,
  getRelatedProducts,
} from "@/features/products/services/products.service"
import { formatPrice } from "@/features/products/utils/format"
import { getCurrentUser } from "@/features/auth/services/session.service"
import { getFavoriteProductIds } from "@/features/favorites/services/favorites.service"
import { getSiteUrl } from "@/lib/site-url"

type ProductDetailPageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({
  params,
}: ProductDetailPageProps): Promise<Metadata> {
  const { id } = await params
  const result = await getProductById(id)

  if (!result.ok) {
    return {
      title: "Anúncio indisponível — Ver-o-Preço",
      robots: { index: false, follow: false },
    }
  }

  if (!result.data) {
    return {
      title: "Anúncio não encontrado — Ver-o-Preço",
      robots: { index: false, follow: false },
    }
  }

  const product = result.data
  const title = `${product.title} — Ver-o-Preço`
  const description = `${product.title} por ${formatPrice(product.price)} em ${product.location.label}. Negocie pelo chat do Ver-o-Preço.`
  const canonicalUrl = `${getSiteUrl()}/products/${id}`
  // OG híbrido: URL pública direta do Storage para anúncios ativos com
  // imagem; o asset de marca é o fallback (e o padrão global). Nunca usar a
  // rota session-aware `/api/listing-images` como `og:image`: crawlers não
  // têm sessão e a resposta é `Cache-Control: private, no-store`.
  const primaryImage =
    product.images.find((image) => image.isPrimary) ?? product.images[0]
  const ogImage = primaryImage?.publicUrl ?? "/og-image.png"

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      locale: "pt_BR",
      siteName: "Ver-o-Preço",
      type: "website",
      url: canonicalUrl,
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  }
}

async function ProductDetailContent({ params }: ProductDetailPageProps) {
  await connection()
  const { id } = await params
  const result = await getProductById(id)

  if (!result.ok) {
    return <ProductErrorState message={result.error} retryHref={`/products/${id}`} />
  }

  if (!result.data) {
    notFound()
  }

  const product = result.data
  const [relatedResult, user] = await Promise.all([
    getRelatedProducts(product.category.id, product.id),
    getCurrentUser(),
  ])
  const relatedProducts = relatedResult.ok ? relatedResult.data : []
  const favoriteIdsResult = await getFavoriteProductIds([
    product.id,
    ...relatedProducts.map((relatedProduct) => relatedProduct.id),
  ])

  // JSON-LD do anúncio para buscadores. Sem dados do vendedor: só o produto
  // e a oferta. O `<` é escapado para `\u003c` para o JSON não quebrar o
  // `<script>` caso o título/descrição contenha marcação.
  const siteUrl = getSiteUrl()
  const canonicalUrl = `${siteUrl}/products/${product.id}`
  const primaryImage =
    product.images.find((image) => image.isPrimary) ?? product.images[0]
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description,
    image: primaryImage?.publicUrl ?? `${siteUrl}/og-image.png`,
    url: canonicalUrl,
    offers: {
      "@type": "Offer",
      price: product.price,
      priceCurrency: "BRL",
      availability: "https://schema.org/InStock",
      url: canonicalUrl,
    },
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ProductDetailView
        product={product}
        relatedProducts={relatedProducts}
        favoriteProductIds={favoriteIdsResult.ok ? favoriteIdsResult.data : []}
        isFavorite={
          favoriteIdsResult.ok &&
          favoriteIdsResult.data.includes(product.id)
        }
        isAuthenticated={Boolean(user)}
        currentUserId={user?.id ?? null}
      />
    </>
  )
}

/**
 * Detalhe público do anúncio.
 *
 * O shell mantém o link de retorno visível enquanto os dados do produto são
 * transmitidos. Produtos inexistentes ou fora do status `active` resultam em
 * 404; falhas de leitura mostram um estado de erro recuperável.
 */
export default function ProductDetailPage({ params }: ProductDetailPageProps) {
  return (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Link
        href="/products"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-primary transition-colors hover:bg-primary-muted focus-visible:outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Voltar para o catálogo
      </Link>

      <div className="mt-6">
        <Suspense fallback={<ProductDetailSkeleton />}>
          <ProductDetailContent params={params} />
        </Suspense>
      </div>
    </main>
  )
}
