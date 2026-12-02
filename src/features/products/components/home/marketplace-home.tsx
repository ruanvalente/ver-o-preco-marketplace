import type { ReactNode } from "react"
import { Suspense } from "react"

import { HeroSection } from "./hero-section"
import { SellCtaBanner } from "./sell-cta-banner"
import { TrustSection } from "./trust-section"
import {
  CategoriesSectionSkeleton,
  RecentListingsSkeleton,
} from "./home-skeleton"

type MarketplaceHomeProps = {
  categoriesSection: ReactNode
  recentListingsSection: ReactNode
}

/**
 * Home composition. The route resolves the data-bound sections and passes them
 * in, keeping this component free of service imports while preserving the
 * original Suspense boundaries and streaming behavior.
 */
export function MarketplaceHome({
  categoriesSection,
  recentListingsSection,
}: MarketplaceHomeProps) {
  return (
    <main className="flex-1">
      <HeroSection />

      <div className="mx-auto w-full max-w-[1320px] space-y-14 px-4 py-12 sm:space-y-16 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
        <Suspense fallback={<CategoriesSectionSkeleton />}>
          {categoriesSection}
        </Suspense>

        <Suspense fallback={<RecentListingsSkeleton />}>
          {recentListingsSection}
        </Suspense>

        <SellCtaBanner />
        <TrustSection />
      </div>
    </main>
  )
}
