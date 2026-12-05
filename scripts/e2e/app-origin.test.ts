// @vitest-environment node

import { NextRequest } from "next/server.js";
import { describe, expect, it, vi } from "vitest";

import { resolveE2EAppOrigin } from "../../e2e/app-origin";
import { installSupabaseSessionCookies } from "../../e2e/supabase-session-cookies";
import { isAllowedOrigin } from "../../src/lib/uploads/http";

describe("E2E application origin", () => {
  it.each([
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "http://localhost:3000",
  ])("matches the Next.js upload request origin for %s", (configured) => {
    const endpoint = "/api/uploads/listings";
    const appOrigin = resolveE2EAppOrigin(configured);
    const request = new NextRequest(appOrigin + endpoint, {
      method: "POST",
      headers: { origin: appOrigin },
    });

    expect(appOrigin).toBe("http://localhost:3000");
    expect(new URL(request.url).origin).toBe(appOrigin);
    expect(isAllowedOrigin(request)).toBe(true);
  });

  it("does not relax the same-origin guard for a loopback mismatch", () => {
    const origin = "http://127.0.0.1:3000";
    const request = new NextRequest(origin + "/api/uploads/listings", {
      method: "POST",
      headers: { origin },
    });

    expect(new URL(request.url).origin).toBe("http://localhost:3000");
    expect(isAllowedOrigin(request)).toBe(false);
  });

  it("installs app cookies on localhost without changing the Supabase cookie name", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://127.0.0.1:3000");
    try {
      const addCookies = vi.fn().mockResolvedValue(undefined);
      await installSupabaseSessionCookies(
        { addCookies } as unknown as Parameters<typeof installSupabaseSessionCookies>[0],
        "http://127.0.0.1:54321",
        { access_token: "fixture" },
      );

      expect(addCookies).toHaveBeenCalledWith([
        expect.objectContaining({
          name: "sb-127-auth-token",
          url: "http://localhost:3000",
        }),
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
