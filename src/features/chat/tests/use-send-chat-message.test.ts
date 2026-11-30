import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useSendChatMessage } from "../hooks/use-send-chat-message"
import type { ChatMessage } from "../types/chat.types"

const mocks = vi.hoisted(() => ({
  sendChatImageAction: vi.fn(),
  sendChatTextAction: vi.fn(),
  deleteChatImage: vi.fn(),
  uploadChatImage: vi.fn(),
  createObjectURL: vi.fn(() => "blob:preview"),
  revokeObjectURL: vi.fn(),
}))

vi.mock("../services/chat.actions", () => ({
  sendChatImageAction: mocks.sendChatImageAction,
  sendChatTextAction: mocks.sendChatTextAction,
}))

vi.mock("../services/chat-storage.service", () => ({
  deleteChatImage: mocks.deleteChatImage,
  uploadChatImage: mocks.uploadChatImage,
}))

const conversationId = "11111111-1111-4111-8111-111111111111"
const userId = "22222222-2222-4222-8222-222222222222"
const attachmentPath = `${conversationId}/${userId}/33333333-3333-4333-8333-333333333333.png`

function createMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    conversationId,
    senderId: userId,
    type: "text",
    content: "Olá",
    attachmentPath: null,
    imageUrl: null,
    createdAt: "2026-11-13T14:00:00.000Z",
    readAt: null,
    ...overrides,
  }
}

const textMessage = createMessage()
const imageMessage = createMessage({
  id: "55555555-5555-4555-8555-555555555555",
  type: "image",
  content: null,
  attachmentPath,
})

function renderSendMessage(onImageCleared = vi.fn()) {
  const onMessageSent = vi.fn()
  const onStopTyping = vi.fn()
  const view = renderHook(() =>
    useSendChatMessage({
      conversationId,
      userId,
      onMessageSent,
      onStopTyping,
      onImageCleared,
    }),
  )

  return { ...view, onImageCleared, onMessageSent, onStopTyping }
}

describe("useSendChatMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("URL", {
      createObjectURL: mocks.createObjectURL,
      revokeObjectURL: mocks.revokeObjectURL,
    })
    mocks.uploadChatImage.mockResolvedValue({ ok: true, data: attachmentPath })
    mocks.sendChatImageAction.mockResolvedValue({ ok: true, data: imageMessage })
    mocks.sendChatTextAction.mockResolvedValue({ ok: true, data: textMessage })
    mocks.deleteChatImage.mockResolvedValue({ ok: true, data: null })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("trims the text, notifies stop typing and clears the text after sending", async () => {
    const { result, onMessageSent, onStopTyping } = renderSendMessage()

    act(() => {
      result.current.handleTextChange("  Olá, ainda está disponível?  ")
    })

    await act(async () => {
      expect(await result.current.sendMessage()).toBe(true)
    })

    expect(onStopTyping).toHaveBeenCalledTimes(1)
    expect(mocks.sendChatTextAction).toHaveBeenCalledWith(
      conversationId,
      "Olá, ainda está disponível?",
    )
    expect(onMessageSent).toHaveBeenCalledWith(textMessage)
    expect(result.current.text).toBe("")
    expect(result.current.isSending).toBe(false)
  })

  it("uploads an image before sending it, clears the preview, then sends text", async () => {
    const { result, onImageCleared, onMessageSent } = renderSendMessage()
    const file = new File(["image"], "image.png", { type: "image/png" })

    act(() => {
      expect(result.current.selectImage(file)).toBe(true)
    })

    expect(mocks.createObjectURL).toHaveBeenCalledWith(file)
    expect(result.current.previewUrl).toBe("blob:preview")

    act(() => {
      result.current.handleTextChange("Olá com imagem")
    })

    await act(async () => {
      expect(await result.current.sendMessage()).toBe(true)
    })

    expect(mocks.uploadChatImage).toHaveBeenCalledWith(conversationId, userId, file)
    expect(mocks.sendChatImageAction).toHaveBeenCalledWith(
      conversationId,
      attachmentPath,
    )
    expect(onMessageSent.mock.calls.map(([message]) => message.id)).toEqual([
      imageMessage.id,
      textMessage.id,
    ])
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:preview")
    expect(onImageCleared).toHaveBeenCalledTimes(1)
    expect(result.current.previewUrl).toBeNull()
    expect(result.current.image).toBeNull()
  })

  it("deletes the uploaded image and keeps the action error when sending fails", async () => {
    const { result, onMessageSent } = renderSendMessage()
    const file = new File(["image"], "image.png", { type: "image/png" })

    act(() => {
      result.current.selectImage(file)
    })
    mocks.sendChatImageAction.mockResolvedValue({
      ok: false,
      error: "Não foi possível enviar a imagem.",
    })

    await act(async () => {
      expect(await result.current.sendMessage()).toBe(false)
    })

    expect(mocks.deleteChatImage).toHaveBeenCalledWith(attachmentPath)
    expect(result.current.error).toBe("Não foi possível enviar a imagem.")
    expect(mocks.sendChatTextAction).not.toHaveBeenCalled()
    expect(onMessageSent).not.toHaveBeenCalled()
  })

  it("reports a retained image when an unexpected failure breaks cleanup", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
    const { result } = renderSendMessage()
    const file = new File(["image"], "image.png", { type: "image/png" })

    act(() => {
      result.current.selectImage(file)
    })
    mocks.sendChatImageAction.mockRejectedValue(new Error("network down"))
    mocks.deleteChatImage.mockResolvedValue({ ok: false, error: "locked" })

    await act(async () => {
      expect(await result.current.sendMessage()).toBe(false)
    })

    expect(consoleError).toHaveBeenCalledWith(
      "[chat] send message",
      expect.any(Error),
    )
    expect(mocks.deleteChatImage).toHaveBeenCalledWith(attachmentPath)
    expect(result.current.error).toBe(
      "Não foi possível enviar a mensagem e a imagem poderá permanecer armazenada temporariamente.",
    )
  })

  it("revokes the preview object URL on unmount", () => {
    const { result, unmount } = renderSendMessage()
    const file = new File(["image"], "image.png", { type: "image/png" })

    act(() => {
      result.current.selectImage(file)
    })
    unmount()

    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:preview")
  })
})
