// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

import { buildJpeg, buildPng } from "@/lib/uploads/tests/fixtures"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  upload: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}))

import { POST } from "@/app/api/uploads/chat/route"

const conversationId = "11111111-1111-4111-8111-111111111111"
const userId = "22222222-2222-4222-8222-222222222222"
const attachmentPath = `${conversationId}/${userId}/33333333-3333-4333-8333-333333333333.png`
const url = "http://localhost/api/uploads/chat"

const fakeClient = {
  auth: { getUser: mocks.getUser },
  storage: { from: mocks.from },
  rpc: mocks.rpc,
}

function createRequest(options: {
  bytes?: Uint8Array
  type?: string
  conversationId?: string
  origin?: string
} = {}) {
  const form = new FormData()
  form.append("conversationId", options.conversationId ?? conversationId)

  if (options.bytes) {
    form.append(
      "file",
      new File([new Uint8Array(options.bytes)], "chat.png", {
        type: options.type ?? "image/png",
      }),
    )
  }

  const headers = new Headers()

  if (options.origin) {
    headers.set("origin", options.origin)
  }

  return new Request(url, { method: "POST", body: form, headers })
}

async function readJson(response: Response) {
  return (await response.json()) as {
    ok: boolean
    code?: string
    error?: string
    data?: { attachmentPath: string }
  }
}

describe("POST /api/uploads/chat", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createClient.mockResolvedValue(fakeClient)
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId } },
      error: null,
    })
    mocks.from.mockReturnValue({ upload: mocks.upload })
    mocks.upload.mockResolvedValue({
      data: { path: attachmentPath },
      error: null,
    })
    mocks.rpc.mockResolvedValue({ data: true, error: null })
  })

  it("checks participation before storing the image at the conversation path", async () => {
    const bytes = buildPng({ width: 800, height: 600 })
    const response = await POST(createRequest({ bytes }))
    const body = await readJson(response)

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(body).toEqual({ ok: true, data: { attachmentPath } })
    expect(mocks.rpc).toHaveBeenCalledWith("is_conversation_participant", {
      p_conversation_id: conversationId,
    })
    expect(mocks.rpc.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.upload.mock.invocationCallOrder[0],
    )
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(mocks.upload.mock.calls[0][0]).toMatch(
      new RegExp(`^${conversationId}/${userId}/[0-9a-f-]{36}\\.png$`),
    )
    expect(mocks.upload.mock.calls[0][2]).toEqual({
      cacheControl: "3600",
      contentType: "image/png",
      upsert: false,
    })
  })

  it("returns 401 without a session and never checks or writes", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null })

    const response = await POST(createRequest({ bytes: buildPng() }))

    expect(response.status).toBe(401)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Sua sessão expirou. Entre novamente.",
    })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 403 for a divergent Origin and never writes", async () => {
    const response = await POST(
      createRequest({ bytes: buildPng(), origin: "https://evil.example" }),
    )

    expect(response.status).toBe(403)
    expect(await readJson(response)).toMatchObject({ code: "forbidden" })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 403 for an invalid conversation id without calling the RPC", async () => {
    const response = await POST(
      createRequest({ bytes: buildPng(), conversationId: "../etc/passwd" }),
    )

    expect(response.status).toBe(403)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "forbidden",
      error: "Esta conversa não está disponível.",
    })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 403 when the caller is not a participant", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null })

    const response = await POST(createRequest({ bytes: buildPng() }))

    expect(response.status).toBe(403)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "forbidden",
      error: "Esta conversa não está disponível.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 503 when the participation check fails", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "permission denied" },
    })

    const response = await POST(createRequest({ bytes: buildPng() }))

    expect(response.status).toBe(503)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "unavailable",
      error: "Não foi possível verificar esta conversa. Tente novamente.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("rejects image/jpg for chat with 415", async () => {
    const response = await POST(
      createRequest({
        bytes: buildJpeg({ width: 10, height: 10 }),
        type: "image/jpg",
      }),
    )

    expect(response.status).toBe(415)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "unsupported_type",
      error: "Formato não suportado. Use uma imagem JPG, PNG ou WebP.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 400 when the signature diverges", async () => {
    const response = await POST(
      createRequest({
        bytes: buildJpeg({ width: 10, height: 10 }),
        type: "image/png",
      }),
    )

    expect(response.status).toBe(400)
    expect(await readJson(response)).toMatchObject({
      code: "signature_mismatch",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 400 when the file field is missing", async () => {
    const response = await POST(createRequest())

    expect(response.status).toBe(400)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "invalid_request",
      error: "Formato não suportado. Use uma imagem JPG, PNG ou WebP.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 413 above 5 MB", async () => {
    const response = await POST(
      createRequest({ bytes: new Uint8Array(5 * 1024 * 1024 + 1) }),
    )

    expect(response.status).toBe(413)
    expect(await readJson(response)).toMatchObject({ code: "too_large" })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 500 without leaking the storage error", async () => {
    mocks.upload.mockResolvedValue({
      data: null,
      error: { message: "boom: internal storage detail" },
    })

    const response = await POST(createRequest({ bytes: buildPng() }))
    const body = await readJson(response)

    expect(response.status).toBe(500)
    expect(body).toEqual({
      ok: false,
      code: "upload_failed",
      error: "Não foi possível enviar a imagem. Tente novamente.",
    })
    expect(JSON.stringify(body)).not.toContain("boom")
  })
})
