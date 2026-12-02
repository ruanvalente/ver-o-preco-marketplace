import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const fromChain = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
  }

  return {
    rpc: vi.fn(),
    from: vi.fn(() => fromChain),
    fromChain,
    storageFrom: vi.fn(),
    createSignedUrls: vi.fn(),
  }
})

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: mocks.rpc,
    from: mocks.from,
    storage: { from: mocks.storageFrom },
  }),
}))

import {
  CHAT_CONVERSATION_PAGE_SIZE,
  CHAT_IMAGE_BUCKET,
  CHAT_MESSAGE_PAGE_SIZE,
  CHAT_SIGNED_URL_TTL_SECONDS,
} from "../constants"
import {
  getUnreadConversationCount,
  loadRecentChatMessages,
} from "../services/chat-client.service"

const conversationId = "11111111-1111-4111-8111-111111111111"
const senderId = "22222222-2222-4222-8222-222222222222"
const MESSAGE_SELECT =
  "id, conversation_id, sender_id, message_type, content, attachment_path, created_at, read_at"

function createRow(
  id: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    conversation_id: conversationId,
    sender_id: senderId,
    message_type: "text",
    content: id,
    attachment_path: null,
    created_at: "2026-01-01T00:00:00.000Z",
    read_at: null,
    ...overrides,
  }
}

describe("getUnreadConversationCount", () => {
  beforeEach(() => {
    mocks.rpc.mockReset()
  })

  it("counts unread conversations across all pages using the RPC rows", async () => {
    const fullPage = () =>
      Array.from({ length: CHAT_CONVERSATION_PAGE_SIZE }, () => ({
        unread_count: "1",
      }))
    mocks.rpc
      .mockResolvedValueOnce({ data: fullPage(), error: null })
      .mockResolvedValueOnce({ data: fullPage(), error: null })
      .mockResolvedValueOnce({
        data: [{ unread_count: "0" }],
        error: null,
      })

    const result = await getUnreadConversationCount()

    expect(result).toBe(2 * CHAT_CONVERSATION_PAGE_SIZE)
    expect(mocks.rpc).toHaveBeenCalledTimes(3)
    expect(mocks.rpc).toHaveBeenCalledWith("get_chat_conversations", {
      p_limit: CHAT_CONVERSATION_PAGE_SIZE,
      p_offset: CHAT_CONVERSATION_PAGE_SIZE,
    })
  })

  it("returns null when the RPC fails or returns an unexpected payload", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: new Error("down") })
    expect(await getUnreadConversationCount()).toBeNull()

    mocks.rpc.mockResolvedValueOnce({
      data: { unexpected: true },
      error: null,
    })
    expect(await getUnreadConversationCount()).toBeNull()
  })
})

describe("loadRecentChatMessages", () => {
  beforeEach(() => {
    mocks.rpc.mockReset()
    mocks.from.mockReset()
    mocks.fromChain.select.mockReset()
    mocks.fromChain.eq.mockReset()
    mocks.fromChain.order.mockReset()
    mocks.fromChain.limit.mockReset()
    mocks.storageFrom.mockReset()
    mocks.createSignedUrls.mockReset()
    vi.spyOn(console, "error").mockImplementation(() => {})

    mocks.from.mockReturnValue(mocks.fromChain)
    mocks.fromChain.select.mockReturnValue(mocks.fromChain)
    mocks.fromChain.eq.mockReturnValue(mocks.fromChain)
    mocks.fromChain.order.mockReturnValue(mocks.fromChain)
    mocks.fromChain.limit.mockResolvedValue({ data: [], error: null })
    mocks.storageFrom.mockReturnValue({
      createSignedUrls: mocks.createSignedUrls,
    })
    mocks.createSignedUrls.mockResolvedValue({ data: [], error: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("reverses the query order before delivering history messages", async () => {
    mocks.fromChain.limit.mockResolvedValue({
      data: [
        createRow("newer"),
        createRow("older"),
        createRow("other", { conversation_id: "99999999-9999-4999-8999-999999999999" }),
      ],
      error: null,
    })
    const onHistoryMessage = vi.fn()
    const onError = vi.fn()

    await loadRecentChatMessages(conversationId, onHistoryMessage, onError)

    expect(mocks.from).toHaveBeenCalledWith("messages")
    expect(mocks.fromChain.select).toHaveBeenCalledWith(MESSAGE_SELECT)
    expect(mocks.fromChain.eq).toHaveBeenCalledWith(
      "conversation_id",
      conversationId,
    )
    expect(mocks.fromChain.order).toHaveBeenNthCalledWith(1, "created_at", {
      ascending: false,
    })
    expect(mocks.fromChain.order).toHaveBeenNthCalledWith(2, "id", {
      ascending: false,
    })
    expect(mocks.fromChain.limit).toHaveBeenCalledWith(CHAT_MESSAGE_PAGE_SIZE)
    expect(onHistoryMessage.mock.calls.map(([message]) => message.id)).toEqual([
      "older",
      "newer",
    ])
    expect(onError).not.toHaveBeenCalled()
  })

  it("signs unique attachment paths and keeps history order", async () => {
    mocks.fromChain.limit.mockResolvedValue({
      data: [
        createRow("newer", {
          message_type: "image",
          attachment_path: `${conversationId}/${senderId}/a.png`,
        }),
        createRow("middle", {
          message_type: "image",
          attachment_path: `${conversationId}/${senderId}/a.png`,
        }),
        createRow("older", {
          message_type: "image",
          attachment_path: `${conversationId}/${senderId}/b.png`,
        }),
      ],
      error: null,
    })
    mocks.createSignedUrls.mockResolvedValue({
      data: [
        {
          path: `${conversationId}/${senderId}/a.png`,
          signedUrl: "signed:a",
        },
        {
          path: `${conversationId}/${senderId}/b.png`,
          signedUrl: "signed:b",
        },
      ],
      error: null,
    })
    const onHistoryMessage = vi.fn()
    const onError = vi.fn()

    await loadRecentChatMessages(conversationId, onHistoryMessage, onError)

    expect(mocks.storageFrom).toHaveBeenCalledWith(CHAT_IMAGE_BUCKET)
    expect(mocks.createSignedUrls).toHaveBeenCalledWith(
      [
        `${conversationId}/${senderId}/b.png`,
        `${conversationId}/${senderId}/a.png`,
      ],
      CHAT_SIGNED_URL_TTL_SECONDS,
    )
    expect(onHistoryMessage.mock.calls.map(([message]) => message.id)).toEqual([
      "older",
      "middle",
      "newer",
    ])
    expect(
      onHistoryMessage.mock.calls.map(([message]) => message.imageUrl),
    ).toEqual(["signed:b", "signed:a", "signed:a"])
    expect(onError).not.toHaveBeenCalled()
  })

  it("reports a query failure without emitting history", async () => {
    mocks.fromChain.limit.mockResolvedValue({
      data: null,
      error: new Error("down"),
    })
    const onHistoryMessage = vi.fn()
    const onError = vi.fn()

    await loadRecentChatMessages(conversationId, onHistoryMessage, onError)

    expect(onError).toHaveBeenCalledWith(
      "Não foi possível atualizar as mensagens da conversa.",
    )
    expect(onHistoryMessage).not.toHaveBeenCalled()
  })

  it("reports a signing failure but still emits messages without image URLs", async () => {
    mocks.fromChain.limit.mockResolvedValue({
      data: [
        createRow("with-image", {
          message_type: "image",
          attachment_path: `${conversationId}/${senderId}/a.png`,
        }),
      ],
      error: null,
    })
    mocks.createSignedUrls.mockResolvedValue({
      data: null,
      error: new Error("storage down"),
    })
    const onHistoryMessage = vi.fn()
    const onError = vi.fn()

    await loadRecentChatMessages(conversationId, onHistoryMessage, onError)

    expect(onError).toHaveBeenCalledWith(
      "Não foi possível atualizar algumas imagens da conversa.",
    )
    expect(onHistoryMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: "with-image", imageUrl: null }),
    )
  })
})
