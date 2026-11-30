"use client"

import Link from "next/link"
import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Save,
  Send,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { cn } from "@/lib/utils"

import { useListingImages } from "../hooks/use-listing-images"
import { parseListingPrice, validateListingForm } from "../schemas/listing.schemas"
import {
  createListingAction,
  updateListingAction,
} from "../services/listing.actions"
import {
  initialListingActionState,
  type Listing,
  type ListingActionState,
  type ListingFormIntent,
} from "../types/listing.types"
import { formatEditablePrice } from "../utils/format"
import {
  ListingFormFields,
  type ListingCategoryOption,
  type ListingFormValues,
} from "./listing-form-fields.ui"
import { ImageUploader } from "./image-uploader"
import { ListingPreview } from "./listing-preview"
import { ListingStatusBadge } from "./listing-status-badge"

export type { ListingCategoryOption } from "./listing-form-fields.ui"

type ListingFormProps = {
  mode: "create" | "edit"
  userId: string
  categories: ListingCategoryOption[]
  listing?: Listing
}

const FIELD_ORDER = [
  "title",
  "description",
  "categoryId",
  "condition",
  "price",
  "city",
  "neighborhood",
  "images",
] as const

function createInitialValues(listing?: Listing): ListingFormValues {
  if (!listing) {
    return {
      title: "",
      description: "",
      categoryId: "",
      condition: "",
      price: "",
      city: "",
      neighborhood: "",
    }
  }

  return {
    title: listing.title,
    description: listing.description,
    categoryId: listing.category.id,
    condition: listing.condition,
    price: formatEditablePrice(listing.price),
    city: listing.location.city,
    neighborhood: listing.location.neighborhood ?? "",
  }
}

function getImageSignature(images: { storagePath: string | null; isPrimary: boolean }[]): string {
  return JSON.stringify(
    images
      .filter((image) => Boolean(image.storagePath))
      .map((image) => [image.storagePath, image.isPrimary]),
  )
}

/**
 * Form for creating and editing a listing.
 *
 * The client validates before calling the Server Action to give immediate
 * feedback, but the same validation runs again on the server. `seller_id` and
 * `status` are never sent by the form: the server derives them from the
 * session and the explicit intent (`draft`, `save` or `publish`).
 */
export function ListingForm({
  mode,
  userId,
  categories,
  listing,
}: ListingFormProps) {
  const defaultIntent: ListingFormIntent = mode === "edit" ? "save" : "draft"
  const initialValues = useMemo(() => createInitialValues(listing), [listing])
  const initialImageSignature = useMemo(
    () =>
      getImageSignature(
        (listing?.images ?? [])
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder),
      ),
    [listing],
  )

  const [values, setValues] = useState<ListingFormValues>(initialValues)
  const [submittingIntent, setSubmittingIntent] =
    useState<ListingFormIntent | null>(null)
  const intentInputRef = useRef<HTMLInputElement>(null)

  const {
    images,
    fileError,
    uploadProgress,
    isUploading,
    hasBlockingUploads,
    canAddMore,
    addFiles,
    retryImage,
    removeImage,
    moveImage,
    setPrimaryImage,
    clearFileError,
    getImagesPayload,
  } = useListingImages({ userId, initialImages: listing?.images ?? [] })

  const imageSignature = getImageSignature(
    images.filter((image) => image.status === "ready"),
  )
  const serializedImages = JSON.stringify(getImagesPayload())

  const valuesDirty =
    values.title !== initialValues.title ||
    values.description !== initialValues.description ||
    values.categoryId !== initialValues.categoryId ||
    values.condition !== initialValues.condition ||
    values.price !== initialValues.price ||
    values.city !== initialValues.city ||
    values.neighborhood !== initialValues.neighborhood

  const isDirty = valuesDirty || imageSignature !== initialImageSignature

  useEffect(() => {
    if (!isDirty) {
      return
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }

    window.addEventListener("beforeunload", handleBeforeUnload)

    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [isDirty])

  const [state, formAction, pending] = useActionState(
    async (
      previousState: ListingActionState,
      formData: FormData,
    ): Promise<ListingActionState> => {
      const validation = validateListingForm(formData)

      if (!validation.ok) {
        const { form, ...fieldErrors } = validation.errors

        return {
          status: "error",
          message: form,
          fieldErrors,
        }
      }

      return mode === "edit"
        ? updateListingAction(previousState, formData)
        : createListingAction(previousState, formData)
    },
    initialListingActionState,
  )

  useEffect(() => {
    if (state.status !== "error" || !state.fieldErrors) {
      return
    }

    const firstInvalidField = FIELD_ORDER.find(
      (field) => state.fieldErrors?.[field],
    )

    if (!firstInvalidField) {
      return
    }

    const element = document.getElementById(firstInvalidField)

    if (element instanceof HTMLElement) {
      element.focus()
    }
  }, [state])

  useEffect(() => {
    if (state.status !== "error") {
      return
    }

    // After an error, the next implicit submission (Enter) falls back to the
    // default action instead of repeating the previous click's intent.
    if (intentInputRef.current) {
      intentInputRef.current.value = defaultIntent
    }
  }, [state, defaultIntent])

  const errors = state.fieldErrors ?? {}
  const parsedPrice = parseListingPrice(values.price)
  const selectedCategoryName =
    categories.find((category) => category.id === values.categoryId)?.name ?? null

  function updateField<K extends keyof ListingFormValues>(
    field: K,
    value: ListingFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  function selectIntent(intent: ListingFormIntent) {
    if (intentInputRef.current) {
      intentInputRef.current.value = intent
    }

    setSubmittingIntent(intent)
  }

  const submitDisabled = pending || hasBlockingUploads
  const canPublish = mode === "create" || listing?.status !== "active"

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Link
        href="/listings"
        className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Meus anúncios
      </Link>

      <header className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-headline-lg-mobile font-bold tracking-tight text-foreground sm:text-headline-lg">
            {mode === "edit" ? "Editar anúncio" : "Novo anúncio"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {mode === "edit"
              ? "Atualize os dados e as imagens do seu anúncio."
              : "Preencha os dados, adicione imagens e publique quando estiver pronto."}
          </p>
        </div>

        {listing ? <ListingStatusBadge status={listing.status} /> : null}
      </header>

      <form
        action={formAction}
        className="mt-6 space-y-6"
        noValidate
        aria-busy={pending}
      >
        <input
          ref={intentInputRef}
          type="hidden"
          name="intent"
          defaultValue={defaultIntent}
        />
        <input type="hidden" name="images" value={serializedImages} />
        {listing ? (
          <input type="hidden" name="listingId" value={listing.id} />
        ) : null}

        {state.status === "error" && state.message ? (
          <FormAlert tone="error">
            <div className="space-y-2">
              <p>{state.message}</p>
              {state.listingId ? (
                <Link
                  href={`/listings/${state.listingId}/edit`}
                  className="inline-block font-semibold underline underline-offset-4"
                >
                  Abrir anúncio salvo
                </Link>
              ) : null}
            </div>
          </FormAlert>
        ) : null}

        {hasBlockingUploads ? (
          <FormAlert tone="info">
            {isUploading
              ? "Aguarde o envio das imagens terminar para salvar o anúncio."
              : "Uma ou mais imagens falharam no envio. Tente novamente ou remova essas imagens antes de salvar."}
          </FormAlert>
        ) : null}

        <ListingFormFields
          values={values}
          errors={errors}
          categories={categories}
          onChange={updateField}
        />

        <section
          aria-labelledby="listing-images-heading"
          className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6"
        >
          <h2
            id="listing-images-heading"
            className="text-headline-sm font-semibold text-foreground"
          >
            Imagens
          </h2>

          <div className="mt-4 space-y-3">
            <ImageUploader
              images={images}
              fileError={fileError}
              uploadProgress={uploadProgress}
              isUploading={isUploading}
              canAddMore={canAddMore}
              onFilesSelected={addFiles}
              onRetry={retryImage}
              onRemove={removeImage}
              onMove={moveImage}
              onSetPrimary={setPrimaryImage}
              onClearError={clearFileError}
            />

            {errors.images ? (
              <p id="images-error" className="text-sm text-destructive">
                {errors.images}
              </p>
            ) : null}
          </div>
        </section>

        <section
          aria-labelledby="listing-actions-heading"
          className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2
                id="listing-actions-heading"
                className="text-headline-sm font-semibold text-foreground"
              >
                Publicação
              </h2>
              <p
                aria-live="polite"
                className={cn(
                  "text-sm",
                  isDirty ? "text-warning-strong" : "text-muted-foreground",
                )}
              >
                {isDirty
                  ? "Você tem alterações não salvas."
                  : "Tudo salvo até aqui."}
              </p>
            </div>

            <ListingPreview
              title={values.title}
              description={values.description}
              categoryName={selectedCategoryName}
              condition={values.condition}
              price={parsedPrice}
              city={values.city}
              neighborhood={values.neighborhood}
              images={images}
            />
          </div>

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button asChild variant="ghost">
              <Link href="/listings">Cancelar</Link>
            </Button>

            <Button
              type="submit"
              variant={mode === "create" ? "outline" : "default"}
              disabled={submitDisabled}
              aria-busy={pending && submittingIntent === defaultIntent}
              onClick={() => selectIntent(defaultIntent)}
            >
              {pending && submittingIntent === defaultIntent ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {mode === "edit" ? "Salvar alterações" : "Salvar rascunho"}
            </Button>

            {canPublish ? (
              <Button
                type="submit"
                variant={mode === "create" ? "default" : "outline"}
                disabled={submitDisabled}
                aria-busy={pending && submittingIntent === "publish"}
                onClick={() => selectIntent("publish")}
              >
                {pending && submittingIntent === "publish" ? (
                  <Loader2
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Send aria-hidden="true" className="size-4" />
                )}
                {pending && submittingIntent === "publish"
                  ? "Publicando…"
                  : "Publicar anúncio"}
              </Button>
            ) : null}
          </div>

          {hasBlockingUploads ? (
            <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              Conclua ou remova as imagens pendentes para liberar a publicação.
            </p>
          ) : null}
        </section>
      </form>
    </div>
  )
}
