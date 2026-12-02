import type { createClient } from "@/lib/supabase/server";
import type { UploadImageRules, UploadResult } from "@/lib/uploads/types";
import { validateUploadImage } from "@/lib/uploads/validate-image";

import {
  CHAT_IMAGE_BUCKET,
  CHAT_IMAGE_MAX_BYTES,
  CHAT_IMAGE_MAX_DIMENSION,
  CHAT_IMAGE_MAX_PIXELS,
  CHAT_IMAGE_MIME_TYPES,
} from "../constants";
import { isConversationId } from "../schemas/chat.schemas";
import { checkConversationParticipation } from "./chat.service";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export const CHAT_UPLOAD_MESSAGES = {
  empty: "O arquivo de imagem está vazio.",
  unsupportedType: "Formato não suportado. Use uma imagem JPG, PNG ou WebP.",
  tooLarge: "A imagem deve ter no máximo 5 MB.",
  corrupt:
    "Não foi possível ler esta imagem. Envie uma imagem JPG, PNG ou WebP válida.",
  unauthenticated: "Sua sessão expirou. Entre novamente.",
  uploadFailed: "Não foi possível enviar a imagem. Tente novamente.",
  conversationUnavailable: "Esta conversa não está disponível.",
  participationUnavailable:
    "Não foi possível verificar esta conversa. Tente novamente.",
} as const;

export const CHAT_IMAGE_UPLOAD_RULES: UploadImageRules = {
  allowedMimeTypes: CHAT_IMAGE_MIME_TYPES,
  maxBytes: CHAT_IMAGE_MAX_BYTES,
  maxDimension: CHAT_IMAGE_MAX_DIMENSION,
  maxPixels: CHAT_IMAGE_MAX_PIXELS,
  messages: {
    empty: CHAT_UPLOAD_MESSAGES.empty,
    unsupportedType: CHAT_UPLOAD_MESSAGES.unsupportedType,
    tooLarge: CHAT_UPLOAD_MESSAGES.tooLarge,
    corrupt: CHAT_UPLOAD_MESSAGES.corrupt,
  },
};

type UploadChatImageInput = {
  supabase: ServerClient;
  userId: string;
  formData: FormData;
};

/**
 * Validates conversation participation before validating and storing the
 * image. The path is `<conversationId>/<uid>/<uuid>.<ext>`; the conversation
 * id comes from the form but is validated and re-checked by the RPC, which
 * derives identity from `auth.uid()`.
 */
export async function uploadChatImageForUser({
  supabase,
  userId,
  formData,
}: UploadChatImageInput): Promise<UploadResult<{ attachmentPath: string }>> {
  const conversationId = formData.get("conversationId");

  if (typeof conversationId !== "string" || !isConversationId(conversationId)) {
    return {
      ok: false,
      code: "forbidden",
      error: CHAT_UPLOAD_MESSAGES.conversationUnavailable,
    };
  }

  const participation = await checkConversationParticipation(conversationId);

  if (!participation.ok) {
    return participation.reason === "unavailable"
      ? {
          ok: false,
          code: "unavailable",
          error: CHAT_UPLOAD_MESSAGES.participationUnavailable,
        }
      : {
          ok: false,
          code: "forbidden",
          error: CHAT_UPLOAD_MESSAGES.conversationUnavailable,
        };
  }

  const file = formData.get("file");

  if (!(file instanceof Blob)) {
    return {
      ok: false,
      code: "invalid_request",
      error: CHAT_UPLOAD_MESSAGES.unsupportedType,
    };
  }

  const validation = await validateUploadImage(file, CHAT_IMAGE_UPLOAD_RULES);

  if (!validation.ok) {
    return validation;
  }

  const attachmentPath = `${conversationId}/${userId}/${crypto.randomUUID()}.${validation.data.extension}`;

  try {
    const { data, error } = await supabase.storage
      .from(CHAT_IMAGE_BUCKET)
      .upload(attachmentPath, validation.data.bytes, {
        cacheControl: "3600",
        contentType: validation.data.mimeType,
        upsert: false,
      });

    if (error || !data) {
      return {
        ok: false,
        code: "upload_failed",
        byteLength: validation.data.bytes.byteLength,
        error: CHAT_UPLOAD_MESSAGES.uploadFailed,
      };
    }

    return { ok: true, data: { attachmentPath: data.path } };
  } catch {
    return {
      ok: false,
      code: "upload_failed",
      byteLength: validation.data.bytes.byteLength,
      error: CHAT_UPLOAD_MESSAGES.uploadFailed,
    };
  }
}
