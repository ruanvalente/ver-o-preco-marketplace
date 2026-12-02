import { createClient } from "@/lib/supabase/server"

type UploadServerClient = Awaited<ReturnType<typeof createClient>>

export type UploadContext =
  | { ok: true; supabase: UploadServerClient; userId: string }
  | { ok: false; code: "unauthenticated" | "unavailable" }

/**
 * Resolves the upload session with the user-scoped SSR client.
 *
 * A missing cookie, a revoked/invalid session (401/403) or a missing user
 * means "not authenticated"; an unexpected failure while creating the client
 * or reading the session means "unavailable". Both cases return before any
 * Storage write. Service-role credentials are never used.
 */
export async function getUploadContext(): Promise<UploadContext> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getUser()

    if (error) {
      const isMissingSession =
        error.name === "AuthSessionMissingError" ||
        error.status === 400 ||
        error.status === 401 ||
        error.status === 403

      return {
        ok: false,
        code: isMissingSession ? "unauthenticated" : "unavailable",
      }
    }

    if (!data.user) {
      return { ok: false, code: "unauthenticated" }
    }

    return { ok: true, supabase, userId: data.user.id }
  } catch {
    return { ok: false, code: "unavailable" }
  }
}
