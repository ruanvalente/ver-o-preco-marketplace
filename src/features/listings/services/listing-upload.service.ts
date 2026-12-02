import type { createClient } from "@/lib/supabase/server"
import type { UploadImageRules, UploadResult } from "@/lib/uploads/types"
import { validateUploadImage } from "@/lib/uploads/validate-image"

import {
  LISTING_IMAGE_ALLOWED_MIME_TYPES,
  LISTING_IMAGE_BUCKET,
  LISTING_IMAGE_MAX_BYTES,
  LISTING_IMAGE_MAX_DIMENSION,
  LISTING_IMAGE_MAX_PIXELS,
} from "../constants"

type ServerClient = Awaited<ReturnType<typeof createClient>>

export type UploadedListingImage = {
  storagePath: string
  url: string
}

export const LISTING_UPLOAD_MESSAGES = {
  empty: "O arquivo de imagem está vazio.",
  unsupportedType: "Formato não suportado. Use JPG, PNG ou WebP.",
  tooLarge: "A imagem deve ter no máximo 5 MB.",
  corrupt:
    "Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.",
  unauthenticated: "Sua sessão expirou. Entre novamente.",
  uploadFailed: "Não foi possível enviar a imagem. Tente novamente.",
} as const

export const LISTING_IMAGE_UPLOAD_RULES: UploadImageRules = {
  allowedMimeTypes: LISTING_IMAGE_ALLOWED_MIME_TYPES,
  maxBytes: LISTING_IMAGE_MAX_BYTES,
  maxDimension: LISTING_IMAGE_MAX_DIMENSION,
  maxPixels: LISTING_IMAGE_MAX_PIXELS,
  messages: {
    empty: LISTING_UPLOAD_MESSAGES.empty,
    unsupportedType: LISTING_UPLOAD_MESSAGES.unsupportedType,
    tooLarge: LISTING_UPLOAD_MESSAGES.tooLarge,
    corrupt: LISTING_UPLOAD_MESSAGES.corrupt,
  },
}

type UploadListingImageInput = {
  supabase: ServerClient
  userId: string
  formData: FormData
}

/**
 * Validates and stores one listing image with the authenticated user client.
 *
 * The path is derived exclusively from the server-side user id; form fields
 * named `userId`, `path`, `filename` or `contentType` are ignored.
 */
export async function uploadListingImageForUser({
  supabase,
  userId,
  formData,
}: UploadListingImageInput): Promise<UploadResult<UploadedListingImage>> {
  const file = formData.get("file")

  if (!(file instanceof Blob)) {
    return {
      ok: false,
      code: "invalid_request",
      error: LISTING_UPLOAD_MESSAGES.unsupportedType,
    }
  }

  const validation = await validateUploadImage(
    file,
    LISTING_IMAGE_UPLOAD_RULES,
  )

  if (!validation.ok) {
    return validation
  }

  const storagePath = `${userId}/${Date.now()}-${crypto.randomUUID()}.${validation.data.extension}`

  try {
    const { data, error } = await supabase.storage
      .from(LISTING_IMAGE_BUCKET)
      .upload(storagePath, validation.data.bytes, {
        cacheControl: "3600",
        contentType: validation.data.mimeType,
        upsert: false,
      })

    if (error || !data) {
      return {
        ok: false,
        code: "upload_failed",
        byteLength: validation.data.bytes.byteLength,
        error: LISTING_UPLOAD_MESSAGES.uploadFailed,
      }
    }

    const { data: publicUrlData } = supabase.storage
      .from(LISTING_IMAGE_BUCKET)
      .getPublicUrl(data.path)

    return {
      ok: true,
      data: {
        storagePath: data.path,
        url: publicUrlData.publicUrl,
      },
    }
  } catch {
    return {
      ok: false,
      code: "upload_failed",
      byteLength: validation.data.bytes.byteLength,
      error: LISTING_UPLOAD_MESSAGES.uploadFailed,
    }
  }
}
