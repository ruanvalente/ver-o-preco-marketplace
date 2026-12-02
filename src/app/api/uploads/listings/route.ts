import {
  hasOversizedContentLength,
  isAllowedOrigin,
  readUploadFormData,
  uploadErrorResponse,
  uploadSuccessResponse,
} from "@/lib/uploads/http"
import { getUploadContext } from "@/lib/uploads/server"

import { LISTING_IMAGE_MAX_BYTES } from "@/features/listings/constants"
import {
  LISTING_UPLOAD_MESSAGES,
  uploadListingImageForUser,
} from "@/features/listings/services/listing-upload.service"

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return uploadErrorResponse(
      "forbidden",
      LISTING_UPLOAD_MESSAGES.uploadFailed,
      "listing",
    )
  }

  const context = await getUploadContext()

  if (!context.ok) {
    const error =
      context.code === "unauthenticated"
        ? LISTING_UPLOAD_MESSAGES.unauthenticated
        : LISTING_UPLOAD_MESSAGES.uploadFailed

    return uploadErrorResponse(context.code, error, "listing")
  }

  if (hasOversizedContentLength(request, LISTING_IMAGE_MAX_BYTES)) {
    return uploadErrorResponse(
      "too_large",
      LISTING_UPLOAD_MESSAGES.tooLarge,
      "listing",
    )
  }

  const formData = await readUploadFormData(request)

  if (!formData) {
    return uploadErrorResponse(
      "corrupt",
      LISTING_UPLOAD_MESSAGES.corrupt,
      "listing",
    )
  }

  const result = await uploadListingImageForUser({
    supabase: context.supabase,
    userId: context.userId,
    formData,
  })

  if (!result.ok) {
    return uploadErrorResponse(
      result.code,
      result.error,
      "listing",
      result.byteLength,
    )
  }

  return uploadSuccessResponse(result.data)
}
