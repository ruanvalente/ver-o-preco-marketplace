import type { createClient } from "@/lib/supabase/server"
import type { UploadImageRules, UploadResult } from "@/lib/uploads/types"
import { validateUploadImage } from "@/lib/uploads/validate-image"

import { AVATAR_BUCKET_NAME } from "../constants"
import {
  AVATAR_ALLOWED_MIME_TYPES,
  AVATAR_MAX_DIMENSION,
  AVATAR_MAX_PIXELS,
  AVATAR_MAX_SIZE_BYTES,
} from "../schemas/profile.schemas"

type ServerClient = Awaited<ReturnType<typeof createClient>>

export const AVATAR_UPLOAD_MESSAGES = {
  empty: "O arquivo de imagem está vazio.",
  unsupportedType: "Formato de imagem não suportado. Use JPG, PNG ou WebP.",
  tooLarge: "A imagem deve ter no máximo 2MB.",
  corrupt:
    "Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.",
  unauthenticated: "Entre na sua conta para alterar seu avatar.",
  uploadFailed: "Não foi possível fazer upload da imagem.",
} as const

export const AVATAR_UPLOAD_RULES: UploadImageRules = {
  allowedMimeTypes: AVATAR_ALLOWED_MIME_TYPES,
  maxBytes: AVATAR_MAX_SIZE_BYTES,
  maxDimension: AVATAR_MAX_DIMENSION,
  maxPixels: AVATAR_MAX_PIXELS,
  messages: {
    empty: AVATAR_UPLOAD_MESSAGES.empty,
    unsupportedType: AVATAR_UPLOAD_MESSAGES.unsupportedType,
    tooLarge: AVATAR_UPLOAD_MESSAGES.tooLarge,
    corrupt: AVATAR_UPLOAD_MESSAGES.corrupt,
  },
}

type UploadAvatarInput = {
  supabase: ServerClient
  userId: string
  formData: FormData
}

/**
 * Validates and stores the caller's avatar at the fixed `<uid>/avatar.<ext>`
 * path. The overwrite is intentional and protected by the bucket policies.
 */
export async function uploadAvatarImageForUser({
  supabase,
  userId,
  formData,
}: UploadAvatarInput): Promise<UploadResult<{ avatarPath: string }>> {
  const file = formData.get("file")

  if (!(file instanceof Blob)) {
    return {
      ok: false,
      code: "invalid_request",
      error: AVATAR_UPLOAD_MESSAGES.unsupportedType,
    }
  }

  const validation = await validateUploadImage(file, AVATAR_UPLOAD_RULES)

  if (!validation.ok) {
    return validation
  }

  const avatarPath = `${userId}/avatar.${validation.data.extension}`

  try {
    const { data, error } = await supabase.storage
      .from(AVATAR_BUCKET_NAME)
      .upload(avatarPath, validation.data.bytes, {
        cacheControl: "3600",
        contentType: validation.data.mimeType,
        upsert: true,
      })

    if (error || !data) {
      return {
        ok: false,
        code: "upload_failed",
        byteLength: validation.data.bytes.byteLength,
        error: AVATAR_UPLOAD_MESSAGES.uploadFailed,
      }
    }

    return { ok: true, data: { avatarPath: data.path } }
  } catch {
    return {
      ok: false,
      code: "upload_failed",
      byteLength: validation.data.bytes.byteLength,
      error: AVATAR_UPLOAD_MESSAGES.uploadFailed,
    }
  }
}
