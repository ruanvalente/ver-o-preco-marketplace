// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getServiceRoleSupabaseClient: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
}))

vi.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleSupabaseClient: mocks.getServiceRoleSupabaseClient,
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

function createPayload() {
  return JSON.stringify({
    name: "LCP",
    value: 1800,
    rating: "good",
    navigationType: "navigate",
  })
}

describe("POST /api/observability/web-vitals", () => {
  let requestText: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost")
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
    mocks.getServiceRoleSupabaseClient.mockReturnValue({ from: mocks.from })
    mocks.from.mockReturnValue({ insert: mocks.insert })
    mocks.insert.mockResolvedValue({ error: null })
    requestText = vi.spyOn(Request.prototype, "text")
  })

  afterEach(() => {
    requestText.mockRestore()
    vi.unstubAllEnvs()
  })

  function expectNoPersistence() {
    expect(mocks.getServiceRoleSupabaseClient).not.toHaveBeenCalled()
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(requestText).not.toHaveBeenCalled()
  }

  async function expectPaused(response: Response) {
    expect(response.status).toBe(410)
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(await response.json()).toEqual({ ok: false, code: "paused" })
  }

  it("returns 410 for a previously valid payload with any Origin", async () => {
    for (const origin of [
      "http://localhost",
      "https://evil.example",
      undefined,
    ]) {
      const response = await POST(createRequest(createPayload(), origin))
      await expectPaused(response)
    }

    expectNoPersistence()
  })

  it("returns 410 for malformed and oversized bodies without reading them", async () => {
    for (const body of ["{", "x".repeat(2049), "", JSON.stringify(null)]) {
      const response = await POST(createRequest(body, "http://localhost"))
      await expectPaused(response)
    }

    expectNoPersistence()
  })

  it("returns 410 without service-role configuration", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "")
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "")

    const response = await POST(
      createRequest(createPayload(), "http://localhost"),
    )

    await expectPaused(response)
    expectNoPersistence()
  })

  it("resists a 100-request flood with varying Origin and body", async () => {
    const origins = [
      "http://localhost",
      "https://evil.example",
      undefined,
      "null",
    ]
    const bodies = [createPayload(), "{", "x".repeat(2049), ""]

    for (let index = 0; index < 100; index += 1) {
      const response = await POST(
        createRequest(bodies[index % bodies.length], origins[index % origins.length]),
      )

      expect(response.status).toBe(410)
      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(await response.json()).toEqual({ ok: false, code: "paused" })
    }

    expectNoPersistence()
  })
})
