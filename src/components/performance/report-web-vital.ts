import type { useReportWebVitals } from "next/web-vitals";

type WebVitalMetric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];

const TRACKED_METRICS = new Set(["TTFB", "FCP", "LCP", "CLS", "INP"]);
const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Keeps query strings and record ids out of the collected metric. */
function sanitizeNavigationURL(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value, "http://localhost").pathname.replace(
      UUID_PATTERN,
      ":id",
    );
  } catch {
    return undefined;
  }
}

/**
 * Reports Core Web Vitals without blocking the page.
 *
 * Collection is paused (ADR-0016): development logs to the console, and no
 * beacon is sent in any environment. Observability must never break the
 * application.
 */
export function reportWebVital(metric: WebVitalMetric): void {
  if (!TRACKED_METRICS.has(metric.name)) {
    return;
  }

  const payload = {
    name: metric.name,
    value: metric.value,
    rating: metric.rating,
    navigationType: metric.navigationType,
    navigationURL: sanitizeNavigationURL(metric.navigationURL),
  };

  if (process.env.NODE_ENV === "production") {
    // Paused per ADR-0016: no endpoint resolution and no sendBeacon call.
    return;
  }

  console.info("[web-vitals]", payload);
}
