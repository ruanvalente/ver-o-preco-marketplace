import type { ChatMessage } from "../types/chat.types";

export type ChatMessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type: string;
  content: string | null;
  attachment_path: string | null;
  created_at: string;
  read_at: string | null;
};

/**
 * Validates untrusted message payloads (Realtime and client catch-up) before
 * they are mapped into the shared chat message shape.
 */
export function parseChatMessageRow(
  value: Record<string, unknown>,
  conversationId: string,
): ChatMessageRow | null {
  if (
    typeof value.id !== "string" ||
    value.conversation_id !== conversationId ||
    typeof value.sender_id !== "string" ||
    (value.message_type !== "text" && value.message_type !== "image") ||
    typeof value.created_at !== "string" ||
    (value.content !== null && typeof value.content !== "string") ||
    (value.attachment_path !== null &&
      typeof value.attachment_path !== "string") ||
    (value.read_at !== null && typeof value.read_at !== "string")
  ) {
    return null;
  }

  return {
    id: value.id,
    conversation_id: conversationId,
    sender_id: value.sender_id,
    message_type: value.message_type,
    content: value.content,
    attachment_path: value.attachment_path,
    created_at: value.created_at,
    read_at: value.read_at,
  };
}

export function mapChatMessage(
  row: ChatMessageRow,
  imageUrl: string | null = null,
): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    type: row.message_type === "image" ? "image" : "text",
    content: row.content,
    attachmentPath: row.attachment_path,
    imageUrl,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}
