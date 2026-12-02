/**
 * Byte-level image builders for tests.
 *
 * This module is intentionally not named `*.test.ts`, so Vitest does not run
 * it as a suite. Builders keep the tests free of binary fixtures and make
 * truncated/divergent variants explicit.
 */

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const result = new Uint8Array(length)
  let offset = 0

  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }

  return result
}

export function asciiBytes(value: string): Uint8Array {
  return new Uint8Array(value.split("").map((character) => character.charCodeAt(0)))
}

export function uint16BE(value: number): Uint8Array {
  return new Uint8Array([(value >>> 8) & 0xff, value & 0xff])
}

export function uint16LE(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff])
}

export function uint24LE(value: number): Uint8Array {
  return new Uint8Array([
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
  ])
}

export function uint32BE(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ])
}

export function uint32LE(value: number): Uint8Array {
  return new Uint8Array([
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  ])
}

let crcTable: Uint32Array | null = null

function getCrcTable(): Uint32Array {
  if (crcTable) {
    return crcTable
  }

  const table = new Uint32Array(256)

  for (let index = 0; index < 256; index += 1) {
    let value = index

    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }

    table[index] = value >>> 0
  }

  crcTable = table
  return table
}

export function crc32(bytes: Uint8Array): number {
  const table = getCrcTable()
  let crc = 0xffffffff

  for (let index = 0; index < bytes.length; index += 1) {
    crc = table[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
  }

  return (crc ^ 0xffffffff) >>> 0
}

export type JpegFixtureOptions = {
  width?: number
  height?: number
  progressive?: boolean
  components?: number
  includeSof?: boolean
  includeEoi?: boolean
  includeSos?: boolean
  sofLengthDelta?: number
  app0LengthOverride?: number
}

export function buildJpeg(options: JpegFixtureOptions = {}): Uint8Array {
  const {
    width = 800,
    height = 600,
    progressive = false,
    components = 3,
    includeSof = true,
    includeEoi = true,
    includeSos = true,
    sofLengthDelta = 0,
    app0LengthOverride,
  } = options

  const soi = new Uint8Array([0xff, 0xd8])
  const app0Payload = new Uint8Array([
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    0x00,
    0x00,
    0x01,
    0x00,
    0x01,
    0x00,
    0x00,
  ])
  const app0 = concatBytes(
    new Uint8Array([0xff, 0xe0]),
    uint16BE(app0LengthOverride ?? app0Payload.length + 2),
    app0Payload,
  )

  const componentSpecs = new Uint8Array(components * 3)

  for (let index = 0; index < components; index += 1) {
    componentSpecs[index * 3] = index + 1
    componentSpecs[index * 3 + 1] = 0x11
    componentSpecs[index * 3 + 2] = 0
  }

  const sofPayload = concatBytes(
    new Uint8Array([8]),
    uint16BE(height),
    uint16BE(width),
    new Uint8Array([components]),
    componentSpecs,
  )
  const sofMarker = progressive ? 0xc2 : 0xc0
  const sof = concatBytes(
    new Uint8Array([0xff, sofMarker]),
    uint16BE(8 + 3 * components + sofLengthDelta),
    sofPayload,
  )

  const sosPayload = concatBytes(
    new Uint8Array([components]),
    new Uint8Array(components * 2),
    new Uint8Array([0, 63, 0]),
  )
  const sos = concatBytes(
    new Uint8Array([0xff, 0xda]),
    uint16BE(sosPayload.length + 2),
    sosPayload,
  )

  const entropy = new Uint8Array([0x01, 0x02, 0x03])
  const eoi = new Uint8Array([0xff, 0xd9])

  return concatBytes(
    soi,
    app0,
    includeSof ? sof : new Uint8Array(),
    includeSos ? sos : new Uint8Array(),
    entropy,
    includeEoi ? eoi : new Uint8Array(),
  )
}

export type PngChunk = {
  type: string
  data: Uint8Array
}

function buildPngChunk(
  type: string,
  data: Uint8Array,
  crcOverride?: number,
): Uint8Array {
  const typeBytes = asciiBytes(type)

  return concatBytes(
    uint32BE(data.length),
    typeBytes,
    data,
    uint32BE(crcOverride ?? crc32(concatBytes(typeBytes, data))),
  )
}

export type PngFixtureOptions = {
  width?: number
  height?: number
  bitDepth?: number
  colorType?: number
  validIhdrCrc?: boolean
  includeIdat?: boolean
  includeIend?: boolean
  includeSignature?: boolean
  extraChunks?: PngChunk[]
  idatLengthOverride?: number
}

export function buildPng(options: PngFixtureOptions = {}): Uint8Array {
  const {
    width = 800,
    height = 600,
    bitDepth = 8,
    colorType = 6,
    validIhdrCrc = true,
    includeIdat = true,
    includeIend = true,
    includeSignature = true,
    extraChunks = [],
    idatLengthOverride,
  } = options

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdrData = concatBytes(
    uint32BE(width),
    uint32BE(height),
    new Uint8Array([bitDepth, colorType, 0, 0, 0]),
  )
  const ihdr = buildPngChunk("IHDR", ihdrData, validIhdrCrc ? undefined : 0)
  const extras = extraChunks.map((chunk) => buildPngChunk(chunk.type, chunk.data))

  let idat: Uint8Array = new Uint8Array()

  if (includeIdat) {
    idat = buildPngChunk(
      "IDAT",
      new Uint8Array([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]),
    )

    if (idatLengthOverride !== undefined) {
      idat.set(uint32BE(idatLengthOverride), 0)
    }
  }

  const iend = includeIend ? buildPngChunk("IEND", new Uint8Array()) : new Uint8Array()

  return concatBytes(
    includeSignature ? signature : new Uint8Array(),
    ihdr,
    ...extras,
    idat,
    iend,
  )
}

function buildRiffChunk(type: string, payload: Uint8Array): Uint8Array {
  return concatBytes(asciiBytes(type), uint32LE(payload.length), payload)
}

function buildRiff(chunks: Uint8Array[]): Uint8Array {
  const body = concatBytes(...chunks)

  return concatBytes(
    asciiBytes("RIFF"),
    uint32LE(body.length + 4),
    asciiBytes("WEBP"),
    body,
  )
}

export type WebpVp8Options = {
  width?: number
  height?: number
  validSignature?: boolean
  chunkSizeOverride?: number
}

export function buildWebpVp8(options: WebpVp8Options = {}): Uint8Array {
  const {
    width = 800,
    height = 600,
    validSignature = true,
    chunkSizeOverride,
  } = options

  const payload = concatBytes(
    new Uint8Array([0x00, 0x00, 0x00]),
    new Uint8Array([0x9d, validSignature ? 0x01 : 0x02, 0x2a]),
    uint16LE(width & 0x3fff),
    uint16LE(height & 0x3fff),
  )
  const chunk = concatBytes(
    asciiBytes("VP8 "),
    uint32LE(chunkSizeOverride ?? payload.length),
    payload,
  )

  return buildRiff([chunk])
}

export type WebpVp8lOptions = {
  width?: number
  height?: number
  validSignature?: boolean
}

export function buildWebpVp8l(options: WebpVp8lOptions = {}): Uint8Array {
  const { width = 640, height = 480, validSignature = true } = options
  const bits = ((height - 1) << 14) | (width - 1)
  const payload = concatBytes(
    new Uint8Array([validSignature ? 0x2f : 0x2e]),
    uint32LE(bits >>> 0),
  )

  return buildRiff([buildRiffChunk("VP8L", payload)])
}

export type WebpVp8xOptions = {
  width?: number
  height?: number
  withAnim?: boolean
}

export function buildWebpVp8x(options: WebpVp8xOptions = {}): Uint8Array {
  const { width = 1920, height = 1080, withAnim = false } = options
  const payload = concatBytes(
    new Uint8Array([0x00, 0x00, 0x00, 0x00]),
    uint24LE(width - 1),
    uint24LE(height - 1),
  )
  const chunks = [buildRiffChunk("VP8X", payload)]

  if (withAnim) {
    chunks.push(buildRiffChunk("ANIM", new Uint8Array(6)))
  }

  return buildRiff(chunks)
}

export function buildUnknownFirstChunk(): Uint8Array {
  return buildRiff([buildRiffChunk("JUNK", new Uint8Array(8))])
}

export function buildWebpWithRiffSizeDelta(delta: number): Uint8Array {
  const valid = buildWebpVp8()
  const riffSize = readUint32LEAt(valid, 4)

  valid.set(uint32LE(riffSize + delta), 4)

  return valid
}

function readUint32LEAt(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  )
}
