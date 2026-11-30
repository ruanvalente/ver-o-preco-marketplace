"use server"

import { redirect } from "next/navigation"

import { requireUser } from "@/features/auth/services/session.service"

import {
  isConversationId,
  isChatCursorTimestamp,
  validateChatAttachmentPath,
  validateMessageText,
  validateProductId,
} from "../schemas/chat.schemas"
import type {
  ChatActionResult,
  ChatActionState,
  ChatMessage,
  ChatMessagePage,
} from "../types/chat.types"
import {
  checkConversationParticipation,
  getConversationMessages,
  markConversationMessagesRead,
  sendChatMessage,
  startOrGetConversation,
} from "./chat.service"

const CONVERSATION_UNAVAILABLE_ERROR = "Esta conversa não está disponível."
const PARTICIPATION_CHECK_ERROR =
  "Não foi possível verificar esta conversa. Tente novamente."

async function participationErrorFor(
  conversationId: string,
): Promise<string | null> {
  const participation = await checkConversationParticipation(conversationId)

  if (participation.ok) {
    return null
  }

  return participation.reason === "unavailable"
    ? PARTICIPATION_CHECK_ERROR
    : CONVERSATION_UNAVAILABLE_ERROR
}

/**
 * Autentica e autoriza o acesso à conversa antes de qualquer leitura ou escrita.
 *
 * `requireUser` vem primeiro para que uma sessão inválida nunca chegue à RPC de
 * participação. A checagem de participação continua fail-closed no serviço, que
 * deriva a identidade de `auth.uid()` no banco; o chamador só recebe o usuário
 * autenticado quando ambas as verificações passam.
 */
async function requireChatParticipant(
  currentPath: string,
  conversationId: string,
) {
  const user = await requireUser(currentPath)
  const participationError = await participationErrorFor(conversationId)

  if (participationError) {
    return { ok: false as const, error: participationError }
  }

  return { ok: true as const, user }
}

export async function startConversationAction(
  _previousState: ChatActionState,
  formData: FormData,
): Promise<ChatActionState> {
  const validation = validateProductId(formData.get("productId"))

  if (!validation.ok) {
    return { status: "error", message: validation.error }
  }

  await requireUser(`/products/${validation.data}`)
  const result = await startOrGetConversation(validation.data)

  if (!result.ok) {
    return { status: "error", message: result.error }
  }

  redirect(`/messages/${result.data}`)
}

export async function sendChatTextAction(
  conversationId: string,
  value: string,
): Promise<ChatActionResult<ChatMessage>> {
  if (!isConversationId(conversationId)) {
    return { ok: false, error: CONVERSATION_UNAVAILABLE_ERROR }
  }

  const validation = validateMessageText(value)

  if (!validation.ok) {
    return { ok: false, error: validation.error }
  }

  const participant = await requireChatParticipant(
    `/messages/${conversationId}`,
    conversationId,
  )

  if (!participant.ok) {
    return { ok: false, error: participant.error }
  }

  return sendChatMessage({
    conversationId,
    senderId: participant.user.id,
    type: "text",
    content: validation.data,
    attachmentPath: null,
  })
}

export async function sendChatImageAction(
  conversationId: string,
  attachmentPath: string,
): Promise<ChatActionResult<ChatMessage>> {
  if (!isConversationId(conversationId)) {
    return { ok: false, error: CONVERSATION_UNAVAILABLE_ERROR }
  }

  const participant = await requireChatParticipant(
    `/messages/${conversationId}`,
    conversationId,
  )

  if (!participant.ok) {
    return { ok: false, error: participant.error }
  }

  const validation = validateChatAttachmentPath(
    attachmentPath,
    conversationId,
    participant.user.id,
  )

  if (!validation.ok) {
    return { ok: false, error: validation.error }
  }

  return sendChatMessage({
    conversationId,
    senderId: participant.user.id,
    type: "image",
    content: null,
    attachmentPath: validation.data,
  })
}

export async function loadOlderChatMessagesAction(
  conversationId: string,
  before: { createdAt: string; id: string },
): Promise<ChatActionResult<ChatMessagePage>> {
  if (
    !isConversationId(conversationId) ||
    !before ||
    !isConversationId(before.id) ||
    !isChatCursorTimestamp(before.createdAt)
  ) {
    return { ok: false, error: "Não foi possível carregar mensagens anteriores." }
  }

  const participant = await requireChatParticipant(
    `/messages/${conversationId}`,
    conversationId,
  )

  if (!participant.ok) {
    return { ok: false, error: participant.error }
  }

  return getConversationMessages(conversationId, before)
}

export async function markChatMessagesReadAction(
  conversationId: string,
): Promise<ChatActionResult<null>> {
  if (!isConversationId(conversationId)) {
    return { ok: false, error: CONVERSATION_UNAVAILABLE_ERROR }
  }

  const participant = await requireChatParticipant(
    `/messages/${conversationId}`,
    conversationId,
  )

  if (!participant.ok) {
    return { ok: false, error: participant.error }
  }

  return markConversationMessagesRead(conversationId, participant.user.id)
}
