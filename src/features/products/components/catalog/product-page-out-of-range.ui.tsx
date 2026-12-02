import Link from "next/link"

import { Button } from "@/components/ui/button"

type ProductPageOutOfRangeProps = {
  firstPageHref: string
}

/**
 * Catalog state shown when the requested page has no items but results exist
 * on other pages.
 */
export function ProductPageOutOfRange({
  firstPageHref,
}: ProductPageOutOfRangeProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
      <h2 className="text-headline-sm font-semibold text-foreground">
        Esta página não existe
      </h2>
      <p className="mt-2 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">
        Os anúncios que você procura estão em outra página.
      </p>
      <Button asChild className="mt-6">
        <Link href={firstPageHref}>Voltar para a primeira página</Link>
      </Button>
    </div>
  )
}
