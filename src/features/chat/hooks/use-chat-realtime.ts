"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { createClient } from "@/lib/supabase/client"

import { loadRecentChatMessages } from "../services/chat-client.service"
import {
  mapChatMessage,
  parseChatMessageRow,
} from "../services/chat-message.service"
import { getChatImageUrl } from "../services/chat-storage.service"
import type { ChatMessage } from "../types/chat.types"

const RECONNECT_BASE_DELAY_MS = 1000
const RECONNECT_MAX_DELAY_MS = 30000
const RECONNECT_JITTER_CAP_MS = 1000

/**
 * Exponential backoff for Realtime reconnects. `attempt` is one-based, so the
 * first failed connection schedules a retry after the base delay. `random` is
 * injectable to keep the schedule deterministic in tests.
 */
export function getRealtimeRetryDelay(
  attempt: number,
  random: () => number = Math.random,
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt))
  const exponential = Math.min(
    RECONNECT_BASE_DELAY_MS * 2 ** (safeAttempt - 1),
    RECONNECT_MAX_DELAY_MS,
  )
  const jitter = Math.floor(random() * RECONNECT_JITTER_CAP_MS)

  return Math.min(exponential + jitter, RECONNECT_MAX_DELAY_MS)
}

type UseChatRealtimeOptions = {
  conversationId: string
  userId: string
  onMessage: (message: ChatMessage) => void
  onHistoryMessage: (message: ChatMessage) => void
}

export function useChatRealtime({
  conversationId,
  userId,
  onMessage,
  onHistoryMessage,
}: UseChatRealtimeOptions) {
  const [isOnline, setIsOnline] = useState(false)
  const [isConnecting, setIsConnecting] = useState(true)
  const [isOtherTyping, setIsOtherTyping] = useState(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const onMessageRef = useRef(onMessage)
  const onHistoryMessageRef = useRef(onHistoryMessage)
  const channelRef = useRef<ReturnType<
    ReturnType<typeof createClient>["channel"]
  > | null>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTypingSentAtRef = useRef(0)

  useEffect(() => {
    onMessageRef.current = onMessage
  }, [onMessage])

  useEffect(() => {
    onHistoryMessageRef.current = onHistoryMessage
  }, [onHistoryMessage])

  useEffect(() => {
    const supabase = createClient()
    let cancelled = false
    let retryAttempt = 0
    let reconnectScheduled = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let currentChannel: ReturnType<
      ReturnType<typeof createClient>["channel"]
    > | null = null

    const clearRetryTimer = () => {
      if (retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
    }

    const connect = () => {
      if (cancelled) {
        return
      }

      reconnectScheduled = false
      const channel = supabase.channel(`conversation:${conversationId}`, {
        config: {
          private: true,
          presence: { key: userId },
        },
      })
      currentChannel = channel
      channelRef.current = channel

      channel
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          (payload) => {
            const row = parseChatMessageRow(
              payload.new as Record<string, unknown>,
              conversationId,
            )

            if (!row) {
              console.error("[chat] Invalid realtime message payload")
              return
            }

            void (async () => {
              let imageUrl: string | null = null

              if (row.attachment_path) {
                const result = await getChatImageUrl(row.attachment_path)
                imageUrl = result.ok ? result.data : null

                if (!result.ok) {
                  setConnectionError(result.error)
                }
              }

              onMessageRef.current(mapChatMessage(row, imageUrl))
            })().catch((error: unknown) => {
              console.error("[chat] handle realtime message", error)
              setConnectionError(
                "Uma nova mensagem chegou, mas não foi possível carregar todo o conteúdo.",
              )
            })
          },
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          (payload) => {
            const row = parseChatMessageRow(
              payload.new as Record<string, unknown>,
              conversationId,
            )

            if (!row) {
              console.error("[chat] Invalid realtime message update payload")
              return
            }

            onMessageRef.current(mapChatMessage(row, null))
          },
        )
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          if (
            payload &&
            typeof payload === "object" &&
            "userId" in payload &&
            payload.userId !== userId
          ) {
            setIsOtherTyping(
              "isTyping" in payload && payload.isTyping === true,
            )
          }
        })
        .on("presence", { event: "sync" }, () => {
          const presence = channel.presenceState()
          const hasOtherParticipant = Object.keys(presence).some(
            (presenceUserId) => presenceUserId !== userId,
          )
          setIsOnline(hasOtherParticipant)

          if (!hasOtherParticipant) {
            setIsOtherTyping(false)
          }
        })
        .subscribe((status) => {
          if (cancelled || currentChannel !== channel) {
            return
          }

          if (status === "SUBSCRIBED") {
            retryAttempt = 0
            clearRetryTimer()
            setIsConnecting(false)
            setConnectionError(null)
            void loadRecentChatMessages(
              conversationId,
              onHistoryMessageRef.current,
              setConnectionError,
            ).catch((error: unknown) => {
              console.error("[chat] sync recent messages", error)
              setConnectionError(
                "Não foi possível atualizar as mensagens da conversa.",
              )
            })
            void channel.track({ userId }).catch((error: unknown) => {
              console.error("[chat] track presence", error)
              setConnectionError("Não foi possível atualizar sua presença.")
            })
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setIsConnecting(true)
            setIsOnline(false)
            setIsOtherTyping(false)
            channelRef.current = null

            if (!reconnectScheduled) {
              reconnectScheduled = true
              retryAttempt += 1
              const delay = getRealtimeRetryDelay(retryAttempt)
              setConnectionError(
                `Conexão instável. Tentando novamente em ${Math.ceil(delay / 1000)}s…`,
              )
              clearRetryTimer()
              void supabase.removeChannel(channel).catch((error: unknown) => {
                console.error("[chat] remove realtime channel", error)
              })
              retryTimer = setTimeout(() => {
                retryTimer = null
                connect()
              }, delay)
            }
          }
        })
    }

    connect()

    return () => {
      cancelled = true
      clearRetryTimer()

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current)
      }

      channelRef.current = null
      const channel = currentChannel
      currentChannel = null

      if (channel) {
        void supabase.removeChannel(channel).catch((error: unknown) => {
          console.error("[chat] remove realtime channel", error)
        })
      }
    }
  }, [conversationId, userId])

  const sendTypingEvent = useCallback((isTyping: boolean) => {
    const channel = channelRef.current

    if (!channel) {
      return
    }

    void channel
      .send({
        type: "broadcast",
        event: "typing",
        payload: { userId, isTyping },
      })
      .then((status) => {
        if (status !== "ok") {
          console.warn("[chat] typing broadcast status", status)
        }
      })
      .catch((error: unknown) => {
        console.error("[chat] broadcast typing", error)
      })
  }, [userId])

  const notifyTyping = useCallback(() => {
    const now = Date.now()

    if (now - lastTypingSentAtRef.current >= 1000) {
      lastTypingSentAtRef.current = now
      sendTypingEvent(true)
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
    }

    typingTimeoutRef.current = setTimeout(() => {
      sendTypingEvent(false)
      typingTimeoutRef.current = null
    }, 1400)
  }, [sendTypingEvent])

  const stopTyping = useCallback(() => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = null
    }

    sendTypingEvent(false)
  }, [sendTypingEvent])

  return {
    isOnline,
    isConnecting,
    isOtherTyping,
    connectionError,
    notifyTyping,
    stopTyping,
  }
}
