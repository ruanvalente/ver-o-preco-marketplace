/**
 * Shared contracts for server-side upload validation.
 *
 * Feature-specific rules (allowlist, limits, messages, bucket and path) live
 * inside each feature. This module only describes the vocabulary shared by the
 * three upload flows.
 */

export type UploadFlow = "listing" | "avatar" | "chat"

export type UploadErrorCode =
  | "invalid_request"
  | "unauthenticated"
  | "forbidden"
  | "unsupported_type"
  | "signature_mismatch"
  | "empty"
  | "too_large"
  | "corrupt"
  | "invalid_dimensions"
  | "upload_failed"
  | "unavailable"

export type UploadImageFamily = "jpeg" | "png" | "webp"

export type UploadImageExtension = "jpg" | "png" | "webp"

export type ValidatedImage = {
  bytes: Uint8Array
  family: UploadImageFamily
  mimeType: "image/jpeg" | "image/png" | "image/webp"
  extension: UploadImageExtension
  width: number
  height: number
}

export type UploadImageMessages = {
  empty: string
  unsupportedType: string
  tooLarge: string
  corrupt: string
}

export type UploadImageRules = {
  allowedMimeTypes: readonly string[]
  maxBytes: number
  maxDimension: number
  maxPixels: number
  messages: UploadImageMessages
}

export type UploadSuccess<T> = { ok: true; data: T }

export type UploadFailure = {
  ok: false
  code: UploadErrorCode
  error: string
  /** Effective or declared size, when already known. Never contains file content. */
  byteLength?: number
}

export type UploadResult<T> = UploadSuccess<T> | UploadFailure
