import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { uploadListingImage } from "../services/listing-storage.service"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}))

vi.mock("@/lib/supabase/client", () => ({
  createClient: mocks.createClient,
}))

const fetchMock = vi.fn()
const uploaded = {
  storagePath: "22222222-2222-4222-8222-222222222222/photo.png",
  url: "https://cdn.example.com/photo.png",
}

function createFile() {
  return new File(["image"], "photo.png", { type: "image/png" })
}

describe("uploadListingImage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("fetch", fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("posts the file to the upload route and maps the response", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, data: uploaded }),
    })
    const file = createFile()

    const result = await uploadListingImage(file)

    expect(result).toEqual({ ok: true, data: uploaded })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0]

    expect(url).toBe("/api/uploads/listings")
    expect(init).toMatchObject({ method: "POST" })
    expect(init.body).toBeInstanceOf(FormData)
    expect((init.body as FormData).get("file")).toBe(file)
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it("uses the server validation message", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({
        ok: false,
        code: "too_large",
        error: "A imagem deve ter no máximo 5 MB.",
      }),
    })

    await expect(uploadListingImage(createFile())).resolves.toEqual({
      ok: false,
      error: "A imagem deve ter no máximo 5 MB.",
    })
  })

  it("falls back to a generic message on transport failures", async () => {
    fetchMock.mockRejectedValue(new Error("network down"))

    await expect(uploadListingImage(createFile())).resolves.toEqual({
      ok: false,
      error: "Não foi possível enviar a imagem. Tente novamente.",
    })
  })

  it("falls back when the response body is not valid JSON", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => {
        throw new Error("invalid json")
      },
    })

    await expect(uploadListingImage(createFile())).resolves.toEqual({
      ok: false,
      error: "Não foi possível enviar a imagem. Tente novamente.",
    })
  })
})
