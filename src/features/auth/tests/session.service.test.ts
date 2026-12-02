import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>()
  return {
    ...actual,
    cache: (fn: (...args: unknown[]) => unknown) => fn,
  }
})

vi.mock("@/config/env", () => ({
  hasSupabaseEnv: () => true,
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}))

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}))

import { getCurrentUser, requireUser } from "../services/session.service"

describe("session.service", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("retorna o usuário autenticado quando a sessão é válida", async () => {
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "user@example.com" } },
          error: null,
        }),
      },
    })

    await expect(getCurrentUser()).resolves.toEqual({
      id: "user-1",
      email: "user@example.com",
    })
  })

  it("requireUser redireciona para login quando não há sessão", async () => {
    mocks.redirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT")
    })
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: null,
        }),
      },
    })

    await expect(requireUser("/dashboard")).rejects.toThrow("NEXT_REDIRECT")
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?next=%2Fdashboard",
    )
  })
})
