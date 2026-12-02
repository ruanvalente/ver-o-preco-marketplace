export type UploadClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string }

type UploadPayload<T> = {
  ok: true
  data: T
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isSuccessPayload<T>(value: unknown): value is UploadPayload<T> {
  return isRecord(value) && value.ok === true && "data" in value
}

/**
 * Sends multipart form data to an upload route and normalizes the JSON
 * contract. Validation messages come from the server; transport or malformed
 * responses fall back to the flow's human-readable message.
 */
export async function postUploadFormData<T>(
  url: string,
  formData: FormData,
  fallbackError: string,
): Promise<UploadClientResult<T>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      body: formData,
    })

    let payload: unknown = null

    try {
      payload = await response.json()
    } catch {
      payload = null
    }

    if (response.ok && isSuccessPayload<T>(payload)) {
      return { ok: true, data: payload.data }
    }

    if (isRecord(payload) && typeof payload.error === "string" && payload.error) {
      return { ok: false, error: payload.error }
    }

    return { ok: false, error: fallbackError }
  } catch {
    return { ok: false, error: fallbackError }
  }
}
