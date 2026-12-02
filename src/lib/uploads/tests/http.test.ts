// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest"

import {
  hasOversizedContentLength,
  isAllowedOrigin,
  readUploadFormData,
  uploadErrorResponse,
} from "../http"

const URL = "https://example.test/api/uploads/listings"
const MAX_BYTES = 5 * 1024 * 1024
const MAX_CONTENT_LENGTH_OVERHEAD_BYTES = 1024 * 1024

function createRequest(
  headers: Record<string, string> = {},
  body?: BodyInit,
): Request {
  return new Request(URL, { method: "POST", headers, body })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("isAllowedOrigin", () => {
  it("rejects an explicit null Origin", () => {
    expect(isAllowedOrigin(createRequest({ origin: "null" }))).toBe(false)
  })

  it("allows absent and same-origin requests, normalizing default ports", () => {
    expect(isAllowedOrigin(createRequest())).toBe(true)
    expect(
      isAllowedOrigin(createRequest({ origin: "https://example.test" })),
    ).toBe(true)
    expect(
      isAllowedOrigin(createRequest({ origin: "https://example.test:443" })),
    ).toBe(true)
    expect(
      isAllowedOrigin(createRequest({ origin: "http://example.test" })),
    ).toBe(false)
  })
})

describe("hasOversizedContentLength", () => {
  it("only flags values above max + 1 MB of multipart overhead", () => {
    expect(
      hasOversizedContentLength(
        createRequest({
          "content-length": String(
            MAX_BYTES + MAX_CONTENT_LENGTH_OVERHEAD_BYTES,
          ),
        }),
        MAX_BYTES,
      ),
    ).toBe(false)

    expect(
      hasOversizedContentLength(
        createRequest({
          "content-length": String(
            MAX_BYTES + MAX_CONTENT_LENGTH_OVERHEAD_BYTES + 1,
          ),
        }),
        MAX_BYTES,
      ),
    ).toBe(true)
  })

  it("maps the early rejection to 413 with no-store", () => {
    const response = uploadErrorResponse(
      "too_large",
      "A imagem deve ter no máximo 5 MB.",
      "listing",
    )

    expect(response.status).toBe(413)
    expect(response.headers.get("cache-control")).toBe("no-store")
  })
})

describe("readUploadFormData", () => {
  it("returns null for a malformed or truncated multipart body", async () => {
    const request = createRequest(
      { "content-type": "multipart/form-data; boundary=abc" },
      '--abc\r\nContent-Disposition: form-data; name="file"\r\n\r\n',
    )

    await expect(readUploadFormData(request)).resolves.toBeNull()
  })

  it("reads a valid multipart body", async () => {
    const form = new FormData()
    form.append("file", new Blob(["image"], { type: "image/png" }), "a.png")

    const result = await readUploadFormData(createRequest({}, form))

    expect(result?.get("file")).toBeInstanceOf(Blob)
  })
})

describe("uploadErrorResponse logging", () => {
  it("includes byteLength only when it is known", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})

    uploadErrorResponse("corrupt", "Não foi possível ler esta imagem.", "listing", 42)

    expect(warn).toHaveBeenLastCalledWith("[uploads] rejected", {
      flow: "listing",
      code: "corrupt",
      byteLength: 42,
    })

    uploadErrorResponse("corrupt", "Não foi possível ler esta imagem.", "listing")

    expect(warn).toHaveBeenLastCalledWith("[uploads] rejected", {
      flow: "listing",
      code: "corrupt",
    })
  })
})
