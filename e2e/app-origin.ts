// NextRequest normalizes loopback IPs to localhost. Use that same app origin
// in Playwright and its browser cookies, without changing the Supabase URL.
export function resolveE2EAppOrigin(
  configured = process.env.NEXT_PUBLIC_SITE_URL,
): string {
  const url = new URL(configured ?? "http://localhost:3000");
  if (url.hostname === "127.0.0.1" || url.hostname === "[::1]") {
    url.hostname = "localhost";
  }
  return url.origin;
}
