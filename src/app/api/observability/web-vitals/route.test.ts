// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  from: vi.fn(),
}))

vi.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleSupabaseClient: vi.fn(() => ({
    from: mocks.from,
  })),
}))

import { POST } from "./route"

const url = "http://localhost/api/observability/web-vitals"

function createRequest(body: string, origin?: string) {
  const headers = new Headers({
    "content-type": "text/plain;charset=UTF-8",
  })

  if (origin) {
    headers.set("origin", origin)
  }

  return new Request(url, {
    method: "POST",
    body,
    headers,
  })
}

function createPayload(navigationType = "navigate") {
  return JSON.stringify({
    name: "LCP",
    value: 1800,
    rating: "good",
    navigationType,
  })
}

describe("POST /api/observability/web-vitals", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost")
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
    mocks.from.mockReturnValue({ insert: mocks.insert })
    mocks.insert.mockResolvedValue({ error: null })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("sanitizes and inserts a tracked metric", async () => {
    const response = await POST(
      createRequest(
        JSON.stringify({
          name: "LCP",
          value: 1800,
          rating: "good",
          navigationType: "navigate",
          navigationURL:
            "https://localhost/products/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?ref=home#top",
        }),
        "http://localhost",
      ),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(mocks.from).toHaveBeenCalledWith("web_vital_events")
    expect(mocks.insert).toHaveBeenCalledWith({
      name: "LCP",
      value: 1800,
      rating: "good",
      navigation_type: "navigate",
      navigation_url: "/products/:id",
    })
  })

  it("rejects a divergent Origin", async () => {
    const response = await POST(
      createRequest(
        JSON.stringify({
          name: "INP",
          value: 120,
          rating: "good",
          navigationType: "navigate",
        }),
        "https://evil.example",
      ),
    )

    expect(response.status).toBe(403)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it("rejects malformed payloads", async () => {
    const response = await POST(createRequest("{", "http://localhost"))

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      ok: false,
      code: "invalid_request",
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it("rejects payloads larger than the request limit", async () => {
    const response = await POST(
      createRequest("x".repeat(2049), "http://localhost"),
    )

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({
      ok: false,
      code: "too_large",
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it("rejects metrics outside the allowlist", async () => {
    const response = await POST(
      createRequest(
        JSON.stringify({
          name: "CUSTOM",
          value: 120,
          rating: "good",
          navigationType: "navigate",
        }),
        "http://localhost",
      ),
    )

    expect(response.status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it("returns 503 without exposing the database error", async () => {
    mocks.insert.mockResolvedValue({
      error: { message: "raw database error" },
    })

    const response = await POST(
      createRequest(
        JSON.stringify({
          name: "TTFB",
          value: 400,
          rating: "good",
          navigationType: "navigate",
        }),
        "http://localhost",
      ),
    )

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      ok: false,
      code: "unavailable",
    })
  })

  it("returns 503 when service-role configuration is missing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "")

    const response = await POST(
      createRequest(createPayload(), "http://localhost"),
    )

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      ok: false,
      code: "unavailable",
    })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("accepts documented navigation types", async () => {
    for (const navigationType of [
      "back-forward",
      "back-forward-cache",
      "restore",
      "soft-navigation",
    ]) {
      const response = await POST(
        createRequest(createPayload(navigationType), "http://localhost"),
      )

      expect(response.status).toBe(200)
    }
  })

  it("rejects requests without Origin", async () => {
    const response = await POST(createRequest(createPayload()))

    expect(response.status).toBe(403)
    expect(mocks.insert).not.toHaveBeenCalled()
  })
})
