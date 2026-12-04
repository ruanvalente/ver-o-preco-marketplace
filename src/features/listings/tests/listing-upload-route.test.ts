// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

import { buildJpeg, buildPng } from "@/lib/uploads/tests/fixtures"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  upload: vi.fn(),
  getPublicUrl: vi.fn(),
  rpc: vi.fn(),
  getServiceRoleClient: vi.fn(),
  serviceFrom: vi.fn(),
  serviceUpload: vi.fn(),
  serviceGetPublicUrl: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}))

vi.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleSupabaseClient: mocks.getServiceRoleClient,
}))

import { POST } from "@/app/api/uploads/listings/route"

const userId = "22222222-2222-4222-8222-222222222222"
const storagePath = `${userId}/1700000000000-33333333-3333-4333-8333-333333333333.png`
const publicUrl = `https://cdn.example.com/${storagePath}`
const url = "http://localhost/api/uploads/listings"

const fakeClient = {
  auth: { getUser: mocks.getUser },
  storage: { from: mocks.from },
  rpc: mocks.rpc,
}

const fakeServiceClient = {
  storage: { from: mocks.serviceFrom },
}

type RequestOptions = {
  bytes?: Uint8Array
  type?: string
  filename?: string
  extras?: Record<string, string>
  origin?: string
}

function createRequest(options: RequestOptions = {}) {
  const form = new FormData()

  if (options.bytes) {
    form.append(
      "file",
      new File([new Uint8Array(options.bytes)], options.filename ?? "photo.png", {
        type: options.type ?? "image/png",
      }),
    )
  }

  for (const [key, value] of Object.entries(options.extras ?? {})) {
    form.append(key, value)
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
    data?: { storagePath: string; url: string }
  }
}

describe("POST /api/uploads/listings", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createClient.mockResolvedValue(fakeClient)
    mocks.getServiceRoleClient.mockReturnValue(fakeServiceClient)
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId } },
      error: null,
    })
    mocks.from.mockReturnValue({
      upload: mocks.upload,
      getPublicUrl: mocks.getPublicUrl,
    })
    mocks.serviceFrom.mockReturnValue({
      upload: mocks.serviceUpload,
      getPublicUrl: mocks.serviceGetPublicUrl,
    })
    mocks.upload.mockResolvedValue({ data: { path: storagePath }, error: null })
    mocks.getPublicUrl.mockReturnValue({ data: { publicUrl } })
    mocks.serviceUpload.mockResolvedValue({
      data: { path: storagePath },
      error: null,
    })
    mocks.serviceGetPublicUrl.mockReturnValue({ data: { publicUrl } })
  })

  it("validates and stores a valid image once with server-derived path and type", async () => {
    const bytes = buildPng({ width: 800, height: 600 })
    mocks.serviceUpload.mockImplementation(async (path: string) => ({
      data: { path },
      error: null,
    }))

    const response = await POST(createRequest({ bytes }))
    const body = await readJson(response)

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(body.ok).toBe(true)
    expect(body.data?.url).toBe(publicUrl)
    expect(body.data?.storagePath).toBe(mocks.serviceUpload.mock.calls[0][0])

    expect(mocks.serviceUpload).toHaveBeenCalledTimes(1)
    const [path, uploadedBytes, options] = mocks.serviceUpload.mock.calls[0]

    expect(path).toMatch(
      new RegExp(`^${userId}/\\d+-[0-9a-f-]{36}\\.png$`),
    )
    expect(uploadedBytes).toBeInstanceOf(Uint8Array)
    expect(Array.from(uploadedBytes as Uint8Array)).toEqual(Array.from(bytes))
    expect(options).toEqual({
      cacheControl: "3600",
      contentType: "image/png",
      upsert: false,
    })
    expect(mocks.serviceGetPublicUrl).toHaveBeenCalledWith(path)
  })

  it("writes through the service-role client, never the user-scoped client", async () => {
    const response = await POST(
      createRequest({ bytes: buildPng({ width: 800, height: 600 }) }),
    )
    const body = await readJson(response)

    expect(response.status).toBe(200)
    expect(body.ok).toBe(true)
    // The Storage write must not go through the user-scoped client: after
    // migration 0023 that client has no INSERT/UPDATE policy on
    // `product-images`, so a write through it would be denied.
    expect(mocks.getServiceRoleClient).toHaveBeenCalledTimes(1)
    expect(mocks.serviceFrom).toHaveBeenCalledWith("product-images")
    expect(mocks.serviceUpload).toHaveBeenCalledTimes(1)
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("returns 500 when the service-role client is unavailable and never writes", async () => {
    mocks.getServiceRoleClient.mockImplementation(() => {
      throw new Error("Missing Supabase service role environment variables")
    })

    const response = await POST(createRequest({ bytes: buildPng() }))
    const body = await readJson(response)

    expect(response.status).toBe(500)
    expect(body).toEqual({
      ok: false,
      code: "upload_failed",
      error: "Não foi possível enviar a imagem. Tente novamente.",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it("ignores client-supplied userId, path, filename and contentType", async () => {
    const response = await POST(
      createRequest({
        bytes: buildJpeg({ width: 100, height: 100 }),
        type: "image/jpeg",
        filename: "evil.png",
        extras: {
          userId: "99999999-9999-4999-8999-999999999999",
          path: "99999999-9999-4999-8999-999999999999/evil.png",
          filename: "evil.png",
          contentType: "text/html",
        },
      }),
    )

    expect(response.status).toBe(200)
    expect(mocks.serviceUpload.mock.calls[0][0]).toMatch(
      new RegExp(`^${userId}/\\d+-[0-9a-f-]{36}\\.jpg$`),
    )
    expect(mocks.serviceUpload.mock.calls[0][2]).toMatchObject({
      contentType: "image/jpeg",
    })
  })

  it("returns 401 without a session and never writes", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null })

    const response = await POST(createRequest({ bytes: buildPng() }))
    const body = await readJson(response)

    expect(response.status).toBe(401)
    expect(body).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Sua sessão expirou. Entre novamente.",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 401 for a revoked or invalid session and never writes", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: {
        name: "AuthApiError",
        status: 401,
        code: "session_not_found",
      },
    })

    const response = await POST(createRequest({ bytes: buildPng() }))
    const body = await readJson(response)

    expect(response.status).toBe(401)
    expect(body).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Sua sessão expirou. Entre novamente.",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 403 for a divergent Origin and never writes", async () => {
    const response = await POST(
      createRequest({
        bytes: buildPng(),
        origin: "https://evil.example",
      }),
    )

    expect(response.status).toBe(403)
    expect(await readJson(response)).toMatchObject({ ok: false, code: "forbidden" })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 415 for a MIME type outside the allowlist", async () => {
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
      error: "Formato não suportado. Use JPG, PNG ou WebP.",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 400 when the real signature diverges from the declared type", async () => {
    const response = await POST(
      createRequest({
        bytes: buildJpeg({ width: 10, height: 10 }),
        type: "image/png",
      }),
    )

    expect(response.status).toBe(400)
    expect(await readJson(response)).toMatchObject({
      ok: false,
      code: "signature_mismatch",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 400 for a truncated image", async () => {
    const response = await POST(
      createRequest({ bytes: buildPng().slice(0, 20) }),
    )

    expect(response.status).toBe(400)
    expect(await readJson(response)).toMatchObject({ code: "corrupt" })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("logs the effective byte length on rejection", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const bytes = buildPng().slice(0, 20)

    try {
      const response = await POST(createRequest({ bytes }))

      expect(response.status).toBe(400)
      expect(warn).toHaveBeenCalledWith("[uploads] rejected", {
        flow: "listing",
        code: "corrupt",
        byteLength: bytes.length,
      })
    } finally {
      warn.mockRestore()
    }
  })

  it("returns 400 for a malformed multipart body", async () => {
    const request = new Request(url, {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=abc" },
      body: '--abc\r\nContent-Disposition: form-data; name="file"\r\n\r\n',
    })

    const response = await POST(request)

    expect(response.status).toBe(400)
    expect(await readJson(response)).toMatchObject({ code: "corrupt" })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 400 for invalid dimensions", async () => {
    const response = await POST(
      createRequest({ bytes: buildPng({ width: 20_000, height: 10 }) }),
    )

    expect(response.status).toBe(400)
    expect(await readJson(response)).toMatchObject({
      code: "invalid_dimensions",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 413 from Content-Length before parsing the body", async () => {
    const request = new Request(url, {
      method: "POST",
      headers: {
        "content-length": String(5 * 1024 * 1024 + 1024 * 1024 + 1),
        "content-type": "multipart/form-data; boundary=abc",
      },
      body: '--abc\r\nContent-Disposition: form-data; name="file"\r\n\r\n',
    })

    const response = await POST(request)

    expect(response.status).toBe(413)
    expect(await readJson(response)).toMatchObject({ code: "too_large" })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 413 when the declared file size exceeds the limit", async () => {
    const response = await POST(
      createRequest({ bytes: new Uint8Array(5 * 1024 * 1024 + 1) }),
    )

    expect(response.status).toBe(413)
    expect(await readJson(response)).toEqual({
      ok: false,
      code: "too_large",
      error: "A imagem deve ter no máximo 5 MB.",
    })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 400 when the file field is missing", async () => {
    const response = await POST(createRequest())

    expect(response.status).toBe(400)
    expect(await readJson(response)).toMatchObject({ code: "invalid_request" })
    expect(mocks.serviceUpload).not.toHaveBeenCalled()
  })

  it("returns 500 without leaking the storage error", async () => {
    mocks.serviceUpload.mockResolvedValue({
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
