import type { UploadErrorCode, UploadFlow } from "./types"

const STATUS_BY_CODE: Record<UploadErrorCode, number> = {
  invalid_request: 400,
  empty: 400,
  corrupt: 400,
  invalid_dimensions: 400,
  unauthenticated: 401,
  forbidden: 403,
  too_large: 413,
  unsupported_type: 415,
  signature_mismatch: 400,
  upload_failed: 500,
  unavailable: 503,
}

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const

const MAX_CONTENT_LENGTH_OVERHEAD_BYTES = 1024 * 1024

export function uploadErrorResponse(
  code: UploadErrorCode,
  error: string,
  flow: UploadFlow,
  byteLength?: number,
): Response {
  const status = STATUS_BY_CODE[code]

  if (status >= 500) {
    console.error(
      "[uploads] failed",
      byteLength === undefined
        ? { flow, code, status }
        : { flow, code, status, byteLength },
    )
  } else {
    console.warn(
      "[uploads] rejected",
      byteLength === undefined
        ? { flow, code }
        : { flow, code, byteLength },
    )
  }

  return Response.json(
    { ok: false, code, error },
    { status, headers: NO_STORE_HEADERS },
  )
}

export function uploadSuccessResponse<T>(data: T): Response {
  return Response.json(
    { ok: true, data },
    { status: 200, headers: NO_STORE_HEADERS },
  )
}

/**
 * Rejects cross-origin browser requests when an Origin header is present.
 * Requests without Origin (tests, non-browser clients) continue; the session
 * and RLS remain the real authorization boundary.
 */
export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")

  if (!origin) {
    return true
  }

  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

/**
 * Early memory guard. The header is never the only size check: the effective
 * byte length is always measured after reading the body.
 */
export function hasOversizedContentLength(
  request: Request,
  maxBytes: number,
): boolean {
  const header = request.headers.get("content-length")

  if (!header) {
    return false
  }

  const contentLength = Number(header)

  return (
    Number.isFinite(contentLength) &&
    contentLength > maxBytes + MAX_CONTENT_LENGTH_OVERHEAD_BYTES
  )
}

/**
 * Reads multipart form data without letting parser errors escape. A truncated
 * or malformed body returns `null` so the route can fail closed with a human
 * message.
 */
export async function readUploadFormData(
  request: Request,
): Promise<FormData | null> {
  try {
    return await request.formData()
  } catch {
    return null
  }
}
