"use client";

import { createClient } from "@/lib/supabase/client";

import {
  CHAT_IMAGE_BUCKET,
  CHAT_MESSAGE_PAGE_SIZE,
  CHAT_SIGNED_URL_TTL_SECONDS,
} from "../constants";
import type { ChatMessage } from "../types/chat.types";
import {
  mapChatMessage,
  parseChatMessageRow,
  type ChatMessageRow,
} from "./chat-message.service";
import { countUnreadConversationsPaginated } from "./unread-count.service";

type ConversationRow = {
  unread_count?: number | string | null;
};

/**
 * Client-side unread conversation count used by the header notification
 * widget. Keeps the paginated RPC fetch and the domain rule in the chat
 * module; the widget owns only Realtime state.
 */
export async function getUnreadConversationCount(): Promise<number | null> {
  const supabase = createClient();

  return countUnreadConversationsPaginated<ConversationRow>(
    async (limit, offset) => {
      const { data, error } = await supabase.rpc("get_chat_conversations", {
        p_limit: limit,
        p_offset: offset,
      });

      if (error || !Array.isArray(data)) {
        console.error("[chat] getUnreadConversationCount", error ?? data);
        return { ok: false, rows: [] };
      }

      return { ok: true, rows: data as ConversationRow[] };
    },
    (row) => row.unread_count,
  );
}

/**
 * Catch-up after a Realtime subscription is established. The query is ordered
 * newest first and reversed before delivery so history callbacks see the same
 * chronological order as the initial page.
 */
export async function loadRecentChatMessages(
  conversationId: string,
  onHistoryMessage: (message: ChatMessage) => void,
  onError: (message: string | null) => void,
): Promise<void> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, message_type, content, attachment_path, created_at, read_at",
    )
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHAT_MESSAGE_PAGE_SIZE);

  if (error) {
    console.error("[chat] sync recent messages", error);
    onError("Não foi possível atualizar as mensagens da conversa.");
    return;
  }

  const rows = (data ?? [])
    .map((value) =>
      parseChatMessageRow(value as Record<string, unknown>, conversationId),
    )
    .filter((row): row is ChatMessageRow => row !== null)
    .reverse();
  const paths = [
    ...new Set(
      rows
        .map((row) => row.attachment_path)
        .filter((path): path is string => Boolean(path)),
    ),
  ];
  const imageUrls = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signedImages, error: signedImagesError } =
      await supabase.storage
        .from(CHAT_IMAGE_BUCKET)
        .createSignedUrls(paths, CHAT_SIGNED_URL_TTL_SECONDS);

    if (signedImagesError) {
      console.error("[chat] sync recent image URLs", signedImagesError);
      onError("Não foi possível atualizar algumas imagens da conversa.");
    } else {
      for (const signedImage of signedImages ?? []) {
        if (signedImage.path && signedImage.signedUrl) {
          imageUrls.set(signedImage.path, signedImage.signedUrl);
        } else if (signedImage.error) {
          console.error("[chat] sync recent image URL", signedImage.error);
        }
      }
    }
  }

  for (const row of rows) {
    onHistoryMessage(
      mapChatMessage(
        row,
        row.attachment_path ? (imageUrls.get(row.attachment_path) ?? null) : null,
      ),
    );
  }
}
