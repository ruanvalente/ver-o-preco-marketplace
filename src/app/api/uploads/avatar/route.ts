import {
  hasOversizedContentLength,
  isAllowedOrigin,
  readUploadFormData,
  uploadErrorResponse,
  uploadSuccessResponse,
} from "@/lib/uploads/http"
import { getUploadContext } from "@/lib/uploads/server"

import { AVATAR_MAX_SIZE_BYTES } from "@/features/profile/schemas/profile.schemas"
import {
  AVATAR_UPLOAD_MESSAGES,
  uploadAvatarImageForUser,
} from "@/features/profile/services/profile-upload.service"

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return uploadErrorResponse(
      "forbidden",
      AVATAR_UPLOAD_MESSAGES.uploadFailed,
      "avatar",
    )
  }

  const context = await getUploadContext()

  if (!context.ok) {
    const error =
      context.code === "unauthenticated"
        ? AVATAR_UPLOAD_MESSAGES.unauthenticated
        : AVATAR_UPLOAD_MESSAGES.uploadFailed

    return uploadErrorResponse(context.code, error, "avatar")
  }

  if (hasOversizedContentLength(request, AVATAR_MAX_SIZE_BYTES)) {
    return uploadErrorResponse(
      "too_large",
      AVATAR_UPLOAD_MESSAGES.tooLarge,
      "avatar",
    )
  }

  const formData = await readUploadFormData(request)

  if (!formData) {
    return uploadErrorResponse(
      "corrupt",
      AVATAR_UPLOAD_MESSAGES.corrupt,
      "avatar",
    )
  }

  const result = await uploadAvatarImageForUser({
    supabase: context.supabase,
    userId: context.userId,
    formData,
  })

  if (!result.ok) {
    return uploadErrorResponse(
      result.code,
      result.error,
      "avatar",
      result.byteLength,
    )
  }

  return uploadSuccessResponse(result.data)
}
