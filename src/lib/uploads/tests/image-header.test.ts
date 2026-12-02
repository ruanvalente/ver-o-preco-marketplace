// @vitest-environment node

import { describe, expect, it } from "vitest"

import { detectImageHeader } from "../image-header"
import {
  asciiBytes,
  buildJpeg,
  buildPng,
  buildUnknownFirstChunk,
  buildWebpVp8,
  buildWebpVp8l,
  buildWebpVp8x,
  buildWebpWithRiffSizeDelta,
} from "./fixtures"

function expectFailure(bytes: Uint8Array, reason?: string) {
  const result = detectImageHeader(bytes)

  expect(result.ok).toBe(false)

  if (!result.ok && reason) {
    expect(result.reason).toBe(reason)
  }
}

describe("detectImageHeader — JPEG", () => {
  it("reads baseline dimensions", () => {
    expect(detectImageHeader(buildJpeg({ width: 800, height: 600 }))).toEqual({
      ok: true,
      family: "jpeg",
      width: 800,
      height: 600,
    })
  })

  it("reads progressive and CMYK frame headers", () => {
    expect(
      detectImageHeader(
        buildJpeg({ width: 1024, height: 768, progressive: true }),
      ),
    ).toMatchObject({ ok: true, width: 1024, height: 768 })

    expect(
      detectImageHeader(buildJpeg({ width: 640, height: 480, components: 4 })),
    ).toMatchObject({ ok: true, width: 640, height: 480 })
  })

  it("rejects a scan without a frame header", () => {
    expectFailure(buildJpeg({ includeSof: false }), "corrupt")
  })

  it("rejects a stream without end-of-image", () => {
    expectFailure(buildJpeg({ includeEoi: false }), "corrupt")
  })

  it("rejects an invalid segment length", () => {
    expectFailure(buildJpeg({ app0LengthOverride: 1 }), "corrupt")
  })

  it("rejects an inconsistent component count", () => {
    expectFailure(buildJpeg({ sofLengthDelta: 1 }), "corrupt")
  })

  it("rejects zero dimensions", () => {
    expectFailure(buildJpeg({ width: 0 }), "invalid_dimensions")
  })

  it("rejects every truncated prefix", () => {
    const valid = buildJpeg({ width: 320, height: 240 })

    for (let length = 0; length < valid.length; length += 1) {
      expectFailure(valid.slice(0, length))
    }
  })
})

describe("detectImageHeader — PNG", () => {
  it("reads IHDR dimensions for small and large images", () => {
    expect(detectImageHeader(buildPng({ width: 1, height: 1 }))).toEqual({
      ok: true,
      family: "png",
      width: 1,
      height: 1,
    })

    expect(
      detectImageHeader(buildPng({ width: 800, height: 600 })),
    ).toMatchObject({ ok: true, width: 800, height: 600 })
  })

  it("accepts unknown chunks such as APNG acTL", () => {
    const bytes = buildPng({
      extraChunks: [
        {
          type: "acTL",
          data: new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1]),
        },
      ],
    })

    expect(detectImageHeader(bytes)).toMatchObject({ ok: true, width: 800 })
  })

  it("rejects zero dimensions", () => {
    expectFailure(buildPng({ width: 0 }), "invalid_dimensions")
  })

  it("rejects a bad IHDR CRC", () => {
    expectFailure(buildPng({ validIhdrCrc: false }), "corrupt")
  })

  it("rejects a missing IEND", () => {
    expectFailure(buildPng({ includeIend: false }), "corrupt")
  })

  it("rejects a missing IDAT", () => {
    expectFailure(buildPng({ includeIdat: false }), "corrupt")
  })

  it("rejects a chunk length outside the buffer", () => {
    expectFailure(buildPng({ idatLengthOverride: 100_000 }), "corrupt")
  })

  it("rejects every truncated prefix", () => {
    const valid = buildPng({ width: 64, height: 64 })

    for (let length = 0; length < valid.length; length += 1) {
      expectFailure(valid.slice(0, length))
    }
  })
})

describe("detectImageHeader — WebP", () => {
  it("reads VP8, VP8L and VP8X dimensions", () => {
    expect(detectImageHeader(buildWebpVp8({ width: 800, height: 600 }))).toEqual(
      {
        ok: true,
        family: "webp",
        width: 800,
        height: 600,
      },
    )

    expect(
      detectImageHeader(buildWebpVp8l({ width: 640, height: 480 })),
    ).toMatchObject({ ok: true, width: 640, height: 480 })

    expect(
      detectImageHeader(buildWebpVp8x({ width: 1920, height: 1080 })),
    ).toMatchObject({ ok: true, width: 1920, height: 1080 })
  })

  it("accepts an animated VP8X container", () => {
    expect(
      detectImageHeader(buildWebpVp8x({ width: 320, height: 240, withAnim: true })),
    ).toMatchObject({ ok: true, width: 320, height: 240 })
  })

  it("rejects a RIFF size larger than the buffer", () => {
    expectFailure(buildWebpWithRiffSizeDelta(16), "corrupt")
  })

  it("rejects an invalid internal VP8 signature", () => {
    expectFailure(buildWebpVp8({ validSignature: false }), "corrupt")
  })

  it("rejects an invalid VP8L signature", () => {
    expectFailure(buildWebpVp8l({ validSignature: false }), "corrupt")
  })

  it("rejects an unknown first chunk", () => {
    expectFailure(buildUnknownFirstChunk(), "corrupt")
  })

  it("rejects zero dimensions", () => {
    expectFailure(buildWebpVp8({ width: 0 }), "invalid_dimensions")
  })

  it("rejects every truncated prefix", () => {
    const fixtures = [
      buildWebpVp8({ width: 320, height: 240 }),
      buildWebpVp8l({ width: 320, height: 240 }),
      buildWebpVp8x({ width: 320, height: 240 }),
    ]

    for (const valid of fixtures) {
      for (let length = 0; length < valid.length; length += 1) {
        expectFailure(valid.slice(0, length))
      }
    }
  })
})

describe("detectImageHeader — generic input", () => {
  it("rejects empty and unknown content", () => {
    expectFailure(new Uint8Array(), "unknown")
    expectFailure(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]), "unknown")
    expectFailure(asciiBytes("GIF89a"), "unknown")
    expectFailure(asciiBytes("%PDF-1.7"), "unknown")
    expectFailure(asciiBytes("<html>"), "unknown")
  })

  it("never throws on arbitrary short buffers", () => {
    for (let length = 0; length < 64; length += 1) {
      const bytes = new Uint8Array(length)

      for (let index = 0; index < length; index += 1) {
        bytes[index] = (index * 37 + length) & 0xff
      }

      expect(() => detectImageHeader(bytes)).not.toThrow()
    }
  })
})
