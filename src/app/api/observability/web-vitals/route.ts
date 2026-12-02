import { getServiceRoleSupabaseClient } from "@/lib/supabase/service-role";

const MAX_BODY_BYTES = 2048;
const TRACKED_METRICS = new Set(["TTFB", "FCP", "LCP", "CLS", "INP"]);
const RATINGS = new Set(["good", "needs-improvement", "poor"]);
const NAVIGATION_TYPES = new Set([
  "navigate",
  "reload",
  "back_forward",
  "back-forward",
  "prerender",
  "back-forward-cache",
  "restore",
  "soft-navigation",
]);
const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

type WebVitalPayload = {
  name: string;
  value: number;
  rating: string;
  navigationType: string;
  navigationURL?: string;
};

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function sanitizeNavigationURL(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length === 0) {
    return undefined;
  }

  try {
    const pathname = new URL(value, "http://localhost").pathname;
    return pathname.replace(UUID_PATTERN, ":id").slice(0, 256);
  } catch {
    return undefined;
  }
}

function isPayload(value: unknown): value is WebVitalPayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Partial<WebVitalPayload>;

  if (typeof payload.name !== "string" || !TRACKED_METRICS.has(payload.name)) {
    return false;
  }

  if (
    typeof payload.value !== "number" ||
    !Number.isFinite(payload.value) ||
    payload.value < 0 ||
    payload.value > 600000
  ) {
    return false;
  }

  if (typeof payload.rating !== "string" || !RATINGS.has(payload.rating)) {
    return false;
  }

  if (
    typeof payload.navigationType !== "string" ||
    !NAVIGATION_TYPES.has(payload.navigationType)
  ) {
    return false;
  }

  return true;
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return Response.json(
      { ok: false, code: "forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json(
      { ok: false, code: "too_large" },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let text: string;

  try {
    text = await request.text();
  } catch {
    return Response.json(
      { ok: false, code: "invalid_request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return Response.json(
      { ok: false, code: "too_large" },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return Response.json(
      { ok: false, code: "invalid_request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isPayload(parsed)) {
    return Response.json(
      { ok: false, code: "invalid_request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const payload = parsed as WebVitalPayload;
  const navigationURL = sanitizeNavigationURL(payload.navigationURL);

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    console.error("[web-vitals] service role configuration missing");
    return Response.json(
      { ok: false, code: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = getServiceRoleSupabaseClient();
  const { error } = await supabase.from("web_vital_events").insert({
    name: payload.name,
    value: payload.value,
    rating: payload.rating,
    navigation_type: payload.navigationType,
    navigation_url: navigationURL ?? null,
  });

  if (error) {
    console.error("[web-vitals] insert failed");
    return Response.json(
      { ok: false, code: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
