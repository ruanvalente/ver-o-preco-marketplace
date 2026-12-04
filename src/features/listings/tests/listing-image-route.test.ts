// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
  download: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}))

import { GET } from "@/app/api/listing-images/route"

const ownerFolder = "22222222-2222-4222-8222-222222222222"
const path = `${ownerFolder}/photo #1.png`

function createRequest(objectPath: string) {
  const url = new URL("http://localhost/api/listing-images")
  url.searchParams.set("path", objectPath)
  return new Request(url)
}

describe("GET /api/listing-images", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.createClient.mockResolvedValue({ storage: { from: mocks.from } })
    mocks.from.mockReturnValue({ download: mocks.download })
  })

  it("serves a permitted image using the current session and a unique upstream cache key", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71])
    mocks.download.mockResolvedValue({
      data: new Blob([bytes], { type: "image/png" }),
      error: null,
    })

    const request = createRequest(path)
    const response = await GET(request)
    await GET(createRequest(path))

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/png")
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
    expect(mocks.createClient).toHaveBeenCalledTimes(2)
    expect(mocks.from).toHaveBeenCalledWith("product-images")
    expect(mocks.download).toHaveBeenNthCalledWith(
      1,
      `${ownerFolder}/photo%20%231.png`,
      { cacheNonce: expect.any(String) },
      { cache: "no-store", signal: request.signal },
    )
    expect(mocks.download.mock.calls[0][1].cacheNonce)
      .not.toBe(mocks.download.mock.calls[1][1].cacheNonce)
  })

  it.each([400, 401, 403, 404])("returns an empty 404 for a Storage denial or miss (%i)", async (status) => {
    mocks.download.mockResolvedValue({
      data: null,
      error: { status, message: "Internal Storage details" },
    })

    const response = await GET(createRequest(path))

    expect(response.status).toBe(404)
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(await response.text()).toBe("")
  })

  it.each(["", "/products/iphone.png", `${ownerFolder}/folder/photo.png`, `${ownerFolder}/photo.txt`])(
    "rejects an invalid image key before contacting Storage (%s)",
    async (invalidPath) => {
      const response = await GET(createRequest(invalidPath))

      expect(response.status).toBe(404)
      expect(mocks.createClient).not.toHaveBeenCalled()
    },
  )

  it("rejects unexpected media types returned by Storage", async () => {
    mocks.download.mockResolvedValue({
      data: new Blob(["Unexpected data"], { type: "text/html" }),
      error: null,
    })

    const response = await GET(createRequest(path))

    expect(response.status).toBe(404)
    expect(await response.text()).toBe("")
  })

  it("returns a generic upstream error without caching", async () => {
    mocks.download.mockResolvedValue({ data: null, error: { status: 503 } })

    const response = await GET(createRequest(path))

    expect(response.status).toBe(502)
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(await response.text()).toBe("")
  })
})
