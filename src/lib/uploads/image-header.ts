import type { UploadImageFamily } from "./types"

/**
 * Minimal, header-only image inspection.
 *
 * The parser never decodes pixel data: it only proves that the container is
 * structurally consistent enough to expose trustworthy dimensions. Every read
 * is bounds-checked and the scan is capped, so malformed input fails closed
 * instead of throwing or looping.
 */

const MAX_SEGMENTS = 1024
const MAX_CHUNKS = 1024

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

export type ImageHeaderFailureReason =
  | "unknown"
  | "corrupt"
  | "invalid_dimensions"

export type ImageHeaderResult =
  | { ok: true; family: UploadImageFamily; width: number; height: number }
  | { ok: false; reason: ImageHeaderFailureReason }

function failure(reason: ImageHeaderFailureReason): ImageHeaderResult {
  return { ok: false, reason }
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1]
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  )
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let value = ""

  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[offset + index])
  }

  return value
}

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) {
    return false
  }

  return PNG_SIGNATURE.every((value, index) => bytes[index] === value)
}

function hasJpegSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

function hasWebpSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === "RIFF" &&
    readAscii(bytes, 8, 4) === "WEBP"
  )
}

export function detectImageFamily(
  bytes: Uint8Array,
): UploadImageFamily | null {
  if (hasJpegSignature(bytes)) {
    return "jpeg"
  }

  if (hasPngSignature(bytes)) {
    return "png"
  }

  if (hasWebpSignature(bytes)) {
    return "webp"
  }

  return null
}

/**
 * JPEG markers that carry a frame header with dimensions.
 * DHT (C4), JPG (C8) and DAC (CC) share the range but are not frame headers.
 */
function isStartOfFrame(marker: number): boolean {
  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  )
}

function containsEndOfImage(bytes: Uint8Array, from: number): boolean {
  for (let index = from; index < bytes.length - 1; index += 1) {
    if (bytes[index] === 0xff && bytes[index + 1] === 0xd9) {
      return true
    }
  }

  return false
}

function readJpegHeader(bytes: Uint8Array): ImageHeaderResult {
  let offset = 2
  let segments = 0
  let frame: { width: number; height: number } | null = null

  while (offset + 1 < bytes.length) {
    segments += 1

    if (segments > MAX_SEGMENTS) {
      return failure("corrupt")
    }

    if (bytes[offset] !== 0xff) {
      return failure("corrupt")
    }

    let markerOffset = offset

    // Fill bytes: any number of 0xFF before the marker code.
    while (markerOffset < bytes.length && bytes[markerOffset] === 0xff) {
      markerOffset += 1
    }

    if (markerOffset >= bytes.length) {
      return failure("corrupt")
    }

    const marker = bytes[markerOffset]

    if (marker === 0x00 || marker === 0xd8) {
      return failure("corrupt")
    }

    if (marker === 0xd9) {
      // End of image before any scan: no dimensions were declared.
      return failure("corrupt")
    }

    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      // Standalone markers without a length field.
      offset = markerOffset + 1
      continue
    }

    if (markerOffset + 2 >= bytes.length) {
      return failure("corrupt")
    }

    const length = readUint16BE(bytes, markerOffset + 1)

    if (length < 2) {
      return failure("corrupt")
    }

    const segmentEnd = markerOffset + 1 + length

    if (segmentEnd > bytes.length) {
      return failure("corrupt")
    }

    if (isStartOfFrame(marker)) {
      if (length < 8) {
        return failure("corrupt")
      }

      const height = readUint16BE(bytes, markerOffset + 4)
      const width = readUint16BE(bytes, markerOffset + 6)
      const components = bytes[markerOffset + 8]

      if (length !== 8 + 3 * components) {
        return failure("corrupt")
      }

      if (components < 1 || components > 4) {
        return failure("corrupt")
      }

      if (width === 0 || height === 0) {
        return failure("invalid_dimensions")
      }

      frame = { width, height }
      offset = segmentEnd
      continue
    }

    if (marker === 0xda) {
      // Start of scan: the frame header must have been read already and the
      // stream must contain an end-of-image marker (Motion Photos keep the
      // EOI before the appended video, so the first EOI is enough).
      if (!frame || !containsEndOfImage(bytes, markerOffset)) {
        return failure("corrupt")
      }

      return {
        ok: true,
        family: "jpeg",
        width: frame.width,
        height: frame.height,
      }
    }

    offset = segmentEnd
  }

  return failure("corrupt")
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

const PNG_BIT_DEPTHS = new Set([1, 2, 4, 8, 16])
const PNG_COLOR_TYPES = new Set([0, 2, 3, 4, 6])
const PNG_IEND_CRC = 0xae426082

function readPngHeader(bytes: Uint8Array): ImageHeaderResult {
  let offset: number = PNG_SIGNATURE.length
  let chunks = 0
  let width = 0
  let height = 0
  let isFirstChunk = true
  let hasImageData = false

  while (offset + 12 <= bytes.length) {
    chunks += 1

    if (chunks > MAX_CHUNKS) {
      return failure("corrupt")
    }

    const length = readUint32BE(bytes, offset)

    if (length > 0x7fffffff) {
      return failure("corrupt")
    }

    const typeStart = offset + 4
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    const chunkEnd = dataEnd + 4

    if (chunkEnd > bytes.length) {
      return failure("corrupt")
    }

    const type = readAscii(bytes, typeStart, 4)

    if (isFirstChunk) {
      if (type !== "IHDR" || length !== 13) {
        return failure("corrupt")
      }

      const bitDepth = bytes[dataStart + 8]
      const colorType = bytes[dataStart + 9]

      if (!PNG_BIT_DEPTHS.has(bitDepth) || !PNG_COLOR_TYPES.has(colorType)) {
        return failure("corrupt")
      }

      const expectedCrc = readUint32BE(bytes, dataEnd)

      if (crc32(bytes.subarray(typeStart, dataEnd)) !== expectedCrc) {
        return failure("corrupt")
      }

      width = readUint32BE(bytes, dataStart)
      height = readUint32BE(bytes, dataStart + 4)

      if (width === 0 || height === 0) {
        return failure("invalid_dimensions")
      }

      isFirstChunk = false
    } else if (type === "IHDR") {
      return failure("corrupt")
    }

    if (type === "IDAT") {
      hasImageData = true
    }

    if (type === "IEND") {
      if (length !== 0 || readUint32BE(bytes, dataEnd) !== PNG_IEND_CRC) {
        return failure("corrupt")
      }

      if (!hasImageData) {
        return failure("corrupt")
      }

      return { ok: true, family: "png", width, height }
    }

    offset = chunkEnd
  }

  return failure("corrupt")
}

function readWebpHeader(bytes: Uint8Array): ImageHeaderResult {
  if (bytes.length < 20) {
    return failure("corrupt")
  }

  const riffSize = readUint32LE(bytes, 4)
  const riffEnd = riffSize + 8

  if (riffEnd > bytes.length || riffEnd < 20) {
    return failure("corrupt")
  }

  const chunkType = readAscii(bytes, 12, 4)
  const chunkSize = readUint32LE(bytes, 16)
  const dataStart = 20
  const dataEnd = dataStart + chunkSize

  if (dataEnd > riffEnd || dataEnd > bytes.length) {
    return failure("corrupt")
  }

  if (chunkType === "VP8 ") {
    if (chunkSize < 10) {
      return failure("corrupt")
    }

    if (
      bytes[dataStart + 3] !== 0x9d ||
      bytes[dataStart + 4] !== 0x01 ||
      bytes[dataStart + 5] !== 0x2a
    ) {
      return failure("corrupt")
    }

    const width = readUint16LE(bytes, dataStart + 6) & 0x3fff
    const height = readUint16LE(bytes, dataStart + 8) & 0x3fff

    if (width === 0 || height === 0) {
      return failure("invalid_dimensions")
    }

    return { ok: true, family: "webp", width, height }
  }

  if (chunkType === "VP8L") {
    if (chunkSize < 5 || bytes[dataStart] !== 0x2f) {
      return failure("corrupt")
    }

    const bits = readUint32LE(bytes, dataStart + 1)
    const width = (bits & 0x3fff) + 1
    const height = ((bits >>> 14) & 0x3fff) + 1

    return { ok: true, family: "webp", width, height }
  }

  if (chunkType === "VP8X") {
    if (chunkSize < 10) {
      return failure("corrupt")
    }

    const width = readUint24LE(bytes, dataStart + 4) + 1
    const height = readUint24LE(bytes, dataStart + 7) + 1

    return { ok: true, family: "webp", width, height }
  }

  return failure("corrupt")
}

/**
 * Reads family and dimensions from the image header.
 *
 * Returns a discriminated result instead of throwing, so callers decide how to
 * translate failures into user-facing messages.
 */
export function detectImageHeader(bytes: Uint8Array): ImageHeaderResult {
  const family = detectImageFamily(bytes)

  if (family === "jpeg") {
    return readJpegHeader(bytes)
  }

  if (family === "png") {
    return readPngHeader(bytes)
  }

  if (family === "webp") {
    return readWebpHeader(bytes)
  }

  return failure("unknown")
}
