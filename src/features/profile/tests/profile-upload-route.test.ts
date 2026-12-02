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

import { POST } from "@/app/api/uploads/avatar/route"

const userId = "22222222-2222-4222-8222-222222222222"
const avatarPath = `${userId}/avatar.png`
const url = "http://localhost/api/uploads/avatar"

const fakeClient = {
  auth: { getUser: mocks.getUser },
  storage: { from: mocks.from },
  rpc: mocks.rpc,
}

function createRequest(options: {
  bytes?: Uint8Array
  type?: string
  origin?: string
} = {}) {
  const form = new FormData()

  if (options.bytes) {
    form.append(
      "file",
      new File([new Uint8Array(options.bytes)], "avatar.png", {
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
    data?: { avatarPath: string }
  }
}

describe("POST /api/uploads/avatar", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createClient.mockResolvedValue(fakeClient)
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId } },
      error: null,
    })
    mocks.from.mockReturnValue({ upload: mocks.upload })
    mocks.upload.mockResolvedValue({ data: { path: avatarPath }, error: null })
  })

  it("stores the avatar at the fixed path with upsert and canonical type", async () => {
    const bytes = buildPng({ width: 400, height: 400 })
    const response = await POST(createRequest({ bytes }))
    const body = await readJson(response)

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(body).toEqual({ ok: true, data: { avatarPath } })
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(mocks.upload).toHaveBeenCalledWith(
      avatarPath,
      expect.any(Uint8Array),
      {
        cacheControl: "3600",
        contentType: "image/png",
        upsert: true,
      },
    )
  })

  it("canonicalizes image/jpg to image/jpeg and .jpg", async () => {
    mocks.upload.mockResolvedValue({
      data: { path: `${userId}/avatar.jpg` },
      error: null,
    })

    const response = await POST(
      createRequest({
        bytes: buildJpeg({ width: 400, height: 400 }),
        type: "image/jpg",
      }),
    )

    expect(response.status).toBe(200)
    expect(mocks.upload.mock.calls[0][0]).toBe(`${userId}/avatar.jpg`)
    expect(mocks.upload.mock.calls[0][2]).toMatchObject({
      contentType: "image/jpeg",
    })
  })

  it("returns 401 without a session and never writes", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null })

    const response = await POST(createRequest({ bytes: buildPng() }))

    expect(response.status).toBe(401)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Entre na sua conta para alterar seu avatar.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 403 for a divergent Origin and never writes", async () => {
    const response = await POST(
      createRequest({ bytes: buildPng(), origin: "https://evil.example" }),
    )

    expect(response.status).toBe(403)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "forbidden",
      error: "Não foi possível fazer upload da imagem.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 415 for a type outside the allowlist", async () => {
    const response = await POST(
      createRequest({
        bytes: buildPng({ width: 10, height: 10 }),
        type: "image/gif",
      }),
    )

    expect(response.status).toBe(415)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "unsupported_type",
      error: "Formato de imagem não suportado. Use JPG, PNG ou WebP.",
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
      error: "Formato de imagem não suportado. Use JPG, PNG ou WebP.",
    })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 413 above 2 MB", async () => {
    const response = await POST(
      createRequest({ bytes: new Uint8Array(2 * 1024 * 1024 + 1) }),
    )

    expect(response.status).toBe(413)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "too_large",
      error: "A imagem deve ter no máximo 2MB.",
    })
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
      error: "Não foi possível fazer upload da imagem.",
    })
    expect(JSON.stringify(body)).not.toContain("boom")
  })
})
