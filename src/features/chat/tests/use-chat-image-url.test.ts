import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useChatImageUrl } from "../hooks/use-chat-image-url"

const mocks = vi.hoisted(() => ({
  getChatImageUrl: vi.fn(),
}))

vi.mock("../services/chat-storage.service", () => ({
  getChatImageUrl: mocks.getChatImageUrl,
}))

const path = "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.png"

describe("useChatImageUrl", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("uses the initial signed URL without loading again", () => {
    const { result } = renderHook(() =>
      useChatImageUrl({ path, initialUrl: "signed:initial" }),
    )

    expect(result.current.imageUrl).toBe("signed:initial")
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(mocks.getChatImageUrl).not.toHaveBeenCalled()
  })

  it("refreshes once per image URL and falls back on a repeated failure", async () => {
    mocks.getChatImageUrl.mockResolvedValue({
      ok: true,
      data: "signed:initial",
    })
    const { result } = renderHook(() =>
      useChatImageUrl({ path, initialUrl: "signed:initial" }),
    )

    await act(async () => {
      result.current.handleImageError()
      await Promise.resolve()
    })

    expect(result.current.attemptedUrl).toBe("signed:initial")
    expect(result.current.imageUrl).toBe("signed:initial")
    expect(result.current.isLoading).toBe(false)
    expect(mocks.getChatImageUrl).toHaveBeenCalledTimes(1)

    await act(async () => {
      result.current.handleImageError()
      await Promise.resolve()
    })

    expect(result.current.error).toBe("Não foi possível carregar esta imagem.")
    expect(mocks.getChatImageUrl).toHaveBeenCalledTimes(1)
  })

  it("loads a signed URL when no initial URL is available", async () => {
    mocks.getChatImageUrl.mockResolvedValue({
      ok: true,
      data: "signed:loaded",
    })

    const { result } = renderHook(() =>
      useChatImageUrl({ path, initialUrl: null }),
    )

    expect(result.current.isLoading).toBe(true)

    await waitFor(() => {
      expect(result.current.imageUrl).toBe("signed:loaded")
    })
    expect(result.current.isLoading).toBe(false)
    expect(mocks.getChatImageUrl).toHaveBeenCalledWith(path)
  })

  it("surfaces the storage error on the initial load", async () => {
    mocks.getChatImageUrl.mockResolvedValue({
      ok: false,
      error: "Esta imagem não está disponível.",
    })

    const { result } = renderHook(() =>
      useChatImageUrl({ path, initialUrl: null }),
    )

    await waitFor(() => {
      expect(result.current.error).toBe("Esta imagem não está disponível.")
    })
    expect(result.current.isLoading).toBe(false)
  })

  it("retries after an error and clears the fallback message", async () => {
    mocks.getChatImageUrl
      .mockResolvedValueOnce({
        ok: false,
        error: "Esta imagem não está disponível.",
      })
      .mockResolvedValueOnce({ ok: true, data: "signed:retry" })

    const { result } = renderHook(() =>
      useChatImageUrl({ path, initialUrl: null }),
    )

    await waitFor(() => {
      expect(result.current.error).toBe("Esta imagem não está disponível.")
    })

    await act(async () => {
      result.current.retry()
      await Promise.resolve()
    })

    expect(result.current.imageUrl).toBe("signed:retry")
    expect(result.current.attemptedUrl).toBeNull()
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
    expect(mocks.getChatImageUrl).toHaveBeenCalledTimes(2)
  })

  it("uses the generic message when the signed URL request throws", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.getChatImageUrl.mockRejectedValue(new Error("network down"))

    const { result } = renderHook(() =>
      useChatImageUrl({ path, initialUrl: null }),
    )

    await waitFor(() => {
      expect(result.current.error).toBe("Não foi possível abrir esta imagem.")
    })
    expect(consoleError).toHaveBeenCalledWith(
      "[chat] load image URL",
      expect.any(Error),
    )
  })
})
