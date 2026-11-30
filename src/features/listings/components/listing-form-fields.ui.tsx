import type { ReactNode } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { PARA_MUNICIPALITIES } from "@/features/auth/data/para-municipalities"
import type { ProductCondition } from "@/features/products/types/product.types"
import { PRODUCT_CONDITION_OPTIONS } from "@/features/products/utils/catalog-options"
import { cn } from "@/lib/utils"

import {
  LISTING_DESCRIPTION_MAX_LENGTH,
  LISTING_NEIGHBORHOOD_MAX_LENGTH,
  LISTING_TITLE_MAX_LENGTH,
  LISTING_TITLE_MIN_LENGTH,
} from "../constants"
import { parseListingPrice } from "../schemas/listing.schemas"
import { formatEditablePrice } from "../utils/format"

export type ListingCategoryOption = {
  id: string
  name: string
}

export type ListingFormValues = {
  title: string
  description: string
  categoryId: string
  condition: ProductCondition | ""
  price: string
  city: string
  neighborhood: string
}

type ListingFormFieldsProps = {
  values: ListingFormValues
  errors: Record<string, string>
  categories: ListingCategoryOption[]
  onChange: <K extends keyof ListingFormValues>(
    field: K,
    value: ListingFormValues[K],
  ) => void
}

const INPUT_CLASS = "h-11 rounded-lg bg-surface-container-low"
const SELECT_VARIANT_CLASS = "h-11 appearance-none rounded-lg bg-surface-container-low pr-10"

type FieldShellProps = {
  id: string
  label: string
  error?: string
  hint?: string
  required?: boolean
  children: ReactNode
}

function FieldShell({
  id,
  label,
  error,
  hint,
  required,
  children,
}: FieldShellProps) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span aria-hidden="true" className="text-destructive">
            {" "}
            *
          </span>
        ) : null}
      </Label>
      {children}
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function ListingFormFields({
  values,
  errors,
  categories,
  onChange,
}: ListingFormFieldsProps) {
  return (
    <>
      <section
        aria-labelledby="listing-basic-heading"
        className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6"
      >
        <h2
          id="listing-basic-heading"
          className="text-headline-sm font-semibold text-foreground"
        >
          Informações básicas
        </h2>

        <div className="mt-4 space-y-5">
          <FieldShell
            id="title"
            label="Título"
            required
            error={errors.title}
            hint={`Entre ${LISTING_TITLE_MIN_LENGTH} e ${LISTING_TITLE_MAX_LENGTH} caracteres.`}
          >
            <Input
              id="title"
              name="title"
              type="text"
              value={values.title}
              onChange={(event) => onChange("title", event.target.value)}
              placeholder="Ex.: iPhone 15 Pro 256GB em ótimo estado"
              autoComplete="off"
              maxLength={LISTING_TITLE_MAX_LENGTH}
              required
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={
                [errors.title ? "title-error" : null, "title-hint"]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              className={INPUT_CLASS}
            />
          </FieldShell>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea
              id="description"
              name="description"
              value={values.description}
              onChange={(event) =>
                onChange("description", event.target.value)
              }
              placeholder="Conte os detalhes, o estado de conservação, o que acompanha o produto…"
              maxLength={LISTING_DESCRIPTION_MAX_LENGTH}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={
                errors.description ? "description-error" : undefined
              }
              className="min-h-32 rounded-lg bg-surface-container-low"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                A descrição é opcional, mas ajuda os compradores.
              </p>
              <p
                aria-live="polite"
                className="text-xs tabular-nums text-muted-foreground"
              >
                {values.description.length}/{LISTING_DESCRIPTION_MAX_LENGTH}
              </p>
            </div>
            {errors.description ? (
              <p id="description-error" className="text-sm text-destructive">
                {errors.description}
              </p>
            ) : null}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <FieldShell
              id="categoryId"
              label="Categoria"
              required
              error={errors.categoryId}
            >
              <div className="relative">
                <Select
                  id="categoryId"
                  name="categoryId"
                  value={values.categoryId}
                  onChange={(event) =>
                    onChange("categoryId", event.target.value)
                  }
                  required
                  aria-invalid={errors.categoryId ? true : undefined}
                  aria-describedby={
                    errors.categoryId ? "categoryId-error" : undefined
                  }
                  className={SELECT_VARIANT_CLASS}
                >
                  <option value="" disabled>
                    Selecione uma categoria
                  </option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
                >
                  ▾
                </span>
              </div>
            </FieldShell>

            <FieldShell
              id="condition"
              label="Condição"
              required
              error={errors.condition}
            >
              <div className="relative">
                <Select
                  id="condition"
                  name="condition"
                  value={values.condition}
                  onChange={(event) =>
                    onChange(
                      "condition",
                      event.target.value as ProductCondition | "",
                    )
                  }
                  required
                  aria-invalid={errors.condition ? true : undefined}
                  aria-describedby={
                    errors.condition ? "condition-error" : undefined
                  }
                  className={SELECT_VARIANT_CLASS}
                >
                  <option value="" disabled>
                    Selecione a condição
                  </option>
                  {PRODUCT_CONDITION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
                >
                  ▾
                </span>
              </div>
            </FieldShell>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="listing-price-heading"
        className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6"
      >
        <h2
          id="listing-price-heading"
          className="text-headline-sm font-semibold text-foreground"
        >
          Preço
        </h2>

        <div className="mt-4">
          <FieldShell
            id="price"
            label="Preço do anúncio"
            required
            error={errors.price}
            hint="Use vírgula para centavos, por exemplo 1.500,00."
          >
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground"
              >
                R$
              </span>
              <Input
                id="price"
                name="price"
                type="text"
                inputMode="decimal"
                value={values.price}
                onChange={(event) => onChange("price", event.target.value)}
                onBlur={() => {
                  const parsed = parseListingPrice(values.price)

                  if (parsed !== null) {
                    onChange("price", formatEditablePrice(parsed))
                  }
                }}
                placeholder="0,00"
                autoComplete="off"
                required
                aria-invalid={errors.price ? true : undefined}
                aria-describedby={
                  [errors.price ? "price-error" : null, "price-hint"]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                className={cn(INPUT_CLASS, "pl-10")}
              />
            </div>
          </FieldShell>
        </div>
      </section>

      <section
        aria-labelledby="listing-location-heading"
        className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6"
      >
        <h2
          id="listing-location-heading"
          className="text-headline-sm font-semibold text-foreground"
        >
          Localização
        </h2>

        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <FieldShell
            id="city"
            label="Município"
            required
            error={errors.city}
          >
            <div className="relative">
              <Select
                id="city"
                name="city"
                value={values.city}
                onChange={(event) => onChange("city", event.target.value)}
                required
                aria-invalid={errors.city ? true : undefined}
                aria-describedby={errors.city ? "city-error" : undefined}
                className={SELECT_VARIANT_CLASS}
              >
                <option value="" disabled>
                  Selecione o município
                </option>
                {PARA_MUNICIPALITIES.map((municipality) => (
                  <option key={municipality} value={municipality}>
                    {municipality}
                  </option>
                ))}
              </Select>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
              >
                ▾
              </span>
            </div>
          </FieldShell>

          <FieldShell
            id="neighborhood"
            label="Bairro"
            error={errors.neighborhood}
            hint="Opcional."
          >
            <Input
              id="neighborhood"
              name="neighborhood"
              type="text"
              value={values.neighborhood}
              onChange={(event) =>
                onChange("neighborhood", event.target.value)
              }
              placeholder="Ex.: Nazaré"
              autoComplete="address-level3"
              maxLength={LISTING_NEIGHBORHOOD_MAX_LENGTH}
              aria-invalid={errors.neighborhood ? true : undefined}
              aria-describedby={
                [errors.neighborhood ? "neighborhood-error" : null, "neighborhood-hint"]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              className={INPUT_CLASS}
            />
          </FieldShell>
        </div>
      </section>
    </>
  )
}
