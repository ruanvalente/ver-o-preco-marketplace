// @vitest-environment node

import { describe, expect, it } from "vitest"

import type { UploadImageRules } from "../types"
import { validateUploadImage } from "../validate-image"
import { buildJpeg, buildPng, buildWebpVp8, concatBytes } from "./fixtures"

const messages = {
  empty: "O arquivo de imagem está vazio.",
  unsupportedType: "Formato não suportado. Use JPG, PNG ou WebP.",
  tooLarge: "A imagem deve ter no máximo 5 MB.",
  corrupt:
    "Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.",
}

const listingRules: UploadImageRules = {
  allowedMimeTypes: ["image/jpeg", "image/jpg", "image/png", "image/webp"],
  maxBytes: 5 * 1024 * 1024,
  maxDimension: 8_192,
  maxPixels: 64_000_000,
  messages,
}

const chatRules: UploadImageRules = {
  ...listingRules,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
}

function blobFrom(bytes: Uint8Array, type: string): Blob {
  return new Blob([new Uint8Array(bytes)], { type })
}

describe("validateUploadImage — declared type and signature", () => {
  it("rejects MIME types outside the allowlist", async () => {
    const bytes = buildPng({ width: 1, height: 1 })

    for (const type of ["image/gif", "image/svg+xml", "text/html"]) {
      const result = await validateUploadImage(
        blobFrom(bytes, type),
        listingRules,
      )

      expect(result).toEqual({
        ok: false,
        code: "unsupported_type",
        error: messages.unsupportedType,
        byteLength: bytes.length,
      })
    }
  })

  it("rejects image/jpg for chat but accepts and canonicalizes it for listings", async () => {
    const bytes = buildJpeg({ width: 10, height: 10 })

    expect(
      await validateUploadImage(blobFrom(bytes, "image/jpg"), chatRules),
    ).toMatchObject({ ok: false, code: "unsupported_type" })

    expect(
      await validateUploadImage(blobFrom(bytes, "image/jpg"), listingRules),
    ).toMatchObject({
      ok: true,
      data: { mimeType: "image/jpeg", extension: "jpg", family: "jpeg" },
    })
  })

  it("rejects a declared MIME that diverges from the real signature", async () => {
    expect(
      await validateUploadImage(
        blobFrom(buildJpeg({ width: 10, height: 10 }), "image/png"),
        listingRules,
      ),
    ).toMatchObject({ ok: false, code: "signature_mismatch" })

    expect(
      await validateUploadImage(
        blobFrom(buildPng({ width: 10, height: 10 }), "image/jpeg"),
        listingRules,
      ),
    ).toMatchObject({ ok: false, code: "signature_mismatch" })
  })

  it("normalizes case and MIME parameters", async () => {
    const result = await validateUploadImage(
      blobFrom(
        buildPng({ width: 10, height: 10 }),
        "IMAGE/PNG; charset=binary",
      ),
      listingRules,
    )

    expect(result).toMatchObject({ ok: true, data: { mimeType: "image/png" } })
  })
})

describe("validateUploadImage — size", () => {
  it("rejects an empty file", async () => {
    expect(
      await validateUploadImage(blobFrom(new Uint8Array(), "image/png"), listingRules),
    ).toEqual({
      ok: false,
      code: "empty",
      error: messages.empty,
      byteLength: 0,
    })
  })

  it("rejects a file above the declared limit", async () => {
    const oversized = concatBytes(
      buildPng({ width: 1, height: 1 }),
      new Uint8Array(5 * 1024 * 1024),
    )

    expect(
      await validateUploadImage(blobFrom(oversized, "image/png"), listingRules),
    ).toEqual({
      ok: false,
      code: "too_large",
      error: messages.tooLarge,
      byteLength: oversized.length,
    })
  })

  it("measures effective bytes even when the declared size lies", async () => {
    const oversized = concatBytes(
      buildPng({ width: 1, height: 1 }),
      new Uint8Array(6 * 1024 * 1024),
    )
    const lyingBlob = {
      type: "image/png",
      size: 10,
      arrayBuffer: async () => new Uint8Array(oversized).buffer,
    } as unknown as Blob

    expect(
      await validateUploadImage(lyingBlob, listingRules),
    ).toEqual({
      ok: false,
      code: "too_large",
      error: messages.tooLarge,
      byteLength: oversized.length,
    })
  })
})

describe("validateUploadImage — structure and dimensions", () => {
  it("rejects truncated content as corrupt", async () => {
    const truncated = buildPng({ width: 100, height: 100 }).slice(0, 20)

    expect(
      await validateUploadImage(blobFrom(truncated, "image/png"), listingRules),
    ).toEqual({
      ok: false,
      code: "corrupt",
      error: messages.corrupt,
      byteLength: truncated.length,
    })
  })

  it("rejects zero, oversized and excessive-pixel dimensions", async () => {
    const cases = [
      buildPng({ width: 0, height: 10 }),
      buildPng({ width: 8_193, height: 10 }),
      buildPng({ width: 8_000, height: 8_001 }),
    ]

    for (const bytes of cases) {
      expect(
        await validateUploadImage(blobFrom(bytes, "image/png"), listingRules),
      ).toEqual({
        ok: false,
        code: "invalid_dimensions",
        error: messages.corrupt,
        byteLength: bytes.length,
      })
    }
  })

  it("accepts a high-resolution phone photo within the new limits", async () => {
    const bytes = buildPng({ width: 8_000, height: 6_000 })

    expect(
      await validateUploadImage(blobFrom(bytes, "image/png"), listingRules),
    ).toMatchObject({
      ok: true,
      data: { width: 8_000, height: 6_000 },
    })
  })

  it("returns canonical data for a valid image", async () => {
    const bytes = buildWebpVp8({ width: 320, height: 240 })
    const result = await validateUploadImage(
      blobFrom(bytes, "image/webp"),
      listingRules,
    )

    expect(result).toMatchObject({
      ok: true,
      data: {
        family: "webp",
        mimeType: "image/webp",
        extension: "webp",
        width: 320,
        height: 240,
      },
    })

    if (result.ok) {
      expect(Array.from(result.data.bytes)).toEqual(Array.from(bytes))
    }
  })
})
