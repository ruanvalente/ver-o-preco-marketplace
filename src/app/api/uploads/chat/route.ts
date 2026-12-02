import {
  hasOversizedContentLength,
  isAllowedOrigin,
  readUploadFormData,
  uploadErrorResponse,
  uploadSuccessResponse,
} from "@/lib/uploads/http"
import { getUploadContext } from "@/lib/uploads/server"

import { CHAT_IMAGE_MAX_BYTES } from "@/features/chat/constants"
import {
  CHAT_UPLOAD_MESSAGES,
  uploadChatImageForUser,
} from "@/features/chat/services/chat-upload.service"

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return uploadErrorResponse(
      "forbidden",
      CHAT_UPLOAD_MESSAGES.uploadFailed,
      "chat",
    )
  }

  const context = await getUploadContext()

  if (!context.ok) {
    const error =
      context.code === "unauthenticated"
        ? CHAT_UPLOAD_MESSAGES.unauthenticated
        : CHAT_UPLOAD_MESSAGES.uploadFailed

    return uploadErrorResponse(context.code, error, "chat")
  }

  if (hasOversizedContentLength(request, CHAT_IMAGE_MAX_BYTES)) {
    return uploadErrorResponse(
      "too_large",
      CHAT_UPLOAD_MESSAGES.tooLarge,
      "chat",
    )
  }

  const formData = await readUploadFormData(request)

  if (!formData) {
    return uploadErrorResponse(
      "corrupt",
      CHAT_UPLOAD_MESSAGES.corrupt,
      "chat",
    )
  }

  const result = await uploadChatImageForUser({
    supabase: context.supabase,
    userId: context.userId,
    formData,
  })

  if (!result.ok) {
    return uploadErrorResponse(
      result.code,
      result.error,
      "chat",
      result.byteLength,
    )
  }

  return uploadSuccessResponse(result.data)
}
