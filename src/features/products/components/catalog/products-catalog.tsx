import type {
  ProductCategorySummary,
  ProductFilters,
  ProductPage,
} from "../../types/product.types"
import { formatListingCount } from "../../utils/format"
import {
  buildProductsHref,
  getActiveFilterCount,
  hasActiveFilters,
} from "../../utils/query"
import { ProductEmptyState } from "../product-empty-state"
import { ProductGrid } from "../product-grid"
import { MobileProductFilters } from "./mobile-product-filters"
import { ProductFiltersForm } from "./product-filters-form"
import { ProductPageOutOfRange } from "./product-page-out-of-range.ui"
import { ProductPagination } from "./product-pagination"
import { ProductSortLinks } from "./product-sort-links"

type ProductsCatalogProps = {
  filters: ProductFilters
  categories: ProductCategorySummary[]
  page: ProductPage
  favoriteProductIds: string[]
}

function ResultsSummary({
  filters,
  total,
}: {
  filters: ProductFilters
  total: number
}) {
  if (filters.q) {
    return (
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">
          {formatListingCount(total)}
        </span>{" "}
        para <span className="font-medium text-foreground">“{filters.q}”</span>
      </p>
    )
  }

  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-semibold text-foreground">
        {formatListingCount(total)}
      </span>{" "}
      {hasActiveFilters(filters) ? "com os filtros aplicados" : "disponíveis"}
    </p>
  )
}

/**
 * Public catalog results. The route resolves filters, listings and favorite
 * IDs once and passes them down, so this component only renders its inputs.
 */
export function ProductsCatalog({
  filters,
  categories,
  page,
  favoriteProductIds,
}: ProductsCatalogProps) {
  const activeFilterCount = getActiveFilterCount(filters)
  const searchKey = buildProductsHref(filters)

  return (
    <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10">
      <aside
        aria-label="Filtros do catálogo"
        className="hidden lg:block"
      >
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
          <h2 className="mb-5 text-headline-sm text-foreground">Filtros</h2>
          <ProductFiltersForm filters={filters} categories={categories} />
        </div>
      </aside>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ResultsSummary filters={filters} total={page.total} />

          <div className="flex min-w-0 items-center gap-2">
            <div className="lg:hidden">
              <MobileProductFilters
                key={searchKey}
                activeCount={activeFilterCount}
              >
                <ProductFiltersForm
                  filters={filters}
                  categories={categories}
                  idPrefix="mobile-filter"
                />
              </MobileProductFilters>
            </div>

            <ProductSortLinks filters={filters} />
          </div>
        </div>

        <div className="mt-6">
          {page.items.length > 0 ? (
            <ProductGrid
              products={page.items}
              favoriteProductIds={favoriteProductIds}
            />
          ) : page.total > 0 ? (
            <ProductPageOutOfRange
              firstPageHref={buildProductsHref(filters, { page: 1 })}
            />
          ) : (
            <ProductEmptyState
              hasFilters={hasActiveFilters(filters)}
              resetHref="/products"
            />
          )}
        </div>

        <ProductPagination filters={filters} totalPages={page.totalPages} />
      </div>
    </div>
  )
}
