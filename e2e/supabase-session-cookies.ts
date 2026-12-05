import type { BrowserContext } from "@playwright/test";

import { resolveE2EAppOrigin } from "./app-origin";

// @supabase/ssr stores the browser session in cookies, not in browser
// storage: the server client reads the same cookies, so a session injected
// into browser storage is invisible to the server (and that storage throws
// SecurityError on about:blank). The cookie value is the session JSON
// base64url-encoded with a `base64-` prefix, split into chunks of at most
// 3180 encoded characters, mirroring createChunks in @supabase/ssr.
export type SupabaseSession = Record<string, unknown>;

const MAX_CHUNK_SIZE = 3180;

export function supabaseSessionCookieName(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

export function chunkSupabaseSessionCookie(
  name: string,
  session: SupabaseSession,
): { name: string; value: string }[] {
  const encoded = `base64-${Buffer.from(JSON.stringify(session), "utf8").toString("base64url")}`;
  const encodedValue = encodeURIComponent(encoded);
  if (encodedValue.length <= MAX_CHUNK_SIZE) {
    return [{ name, value: encoded }];
  }
  const chunks: { name: string; value: string }[] = [];
  let rest = encodedValue;
  while (rest.length > 0) {
    let head = rest.slice(0, MAX_CHUNK_SIZE);
    const lastEscape = head.lastIndexOf("%");
    if (lastEscape > MAX_CHUNK_SIZE - 3) {
      head = head.slice(0, lastEscape);
    }
    let decoded = "";
    while (head.length > 0) {
      try {
        decoded = decodeURIComponent(head);
        break;
      } catch (error) {
        if (error instanceof URIError && head.at(-3) === "%" && head.length > 3) {
          head = head.slice(0, head.length - 3);
        } else {
          throw error;
        }
      }
    }
    chunks.push({ name: `${name}.${chunks.length}`, value: decoded });
    rest = rest.slice(head.length);
  }
  return chunks;
}

export async function installSupabaseSessionCookies(
  context: BrowserContext,
  supabaseUrl: string,
  session: SupabaseSession,
): Promise<void> {
  const origin = resolveE2EAppOrigin();
  const cookies = chunkSupabaseSessionCookie(
    supabaseSessionCookieName(supabaseUrl),
    session,
  ).map((cookie) => ({ ...cookie, url: origin }));
  await context.addCookies(cookies);
}
