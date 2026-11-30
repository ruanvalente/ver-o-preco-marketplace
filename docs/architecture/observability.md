# Observability and performance

Status: documentation-only review (2026-11-30). No performance code was
changed, no collector was configured and no environment variable was added.
Decision D4 applies: no performance change without measured evidence.

## 1. Current state

Web Vitals are collected in the browser with the Next.js App Router hook and a
small, dependency-free reporter:

- `src/components/performance/web-vitals.tsx:3-12` registers
  `useReportWebVitals` with a module-level callback (`:7-9`), so the hook keeps
  a stable reference. The component renders nothing.
- `src/app/layout.tsx:4,35` mounts `<WebVitals />` in the root layout, covering
  every page.
- `src/components/performance/report-web-vital.ts:5` tracks exactly `TTFB`,
  `FCP`, `LCP`, `CLS` and `INP`; other metric names are ignored at `:33-35`.
- Payload fields are name, value, rating, navigation type and sanitized URL
  (`src/components/performance/report-web-vital.ts:37-43`).
- URL sanitization at `src/components/performance/report-web-vital.ts:6-23`
  keeps only the `pathname` (no query string or hash) and replaces UUIDs with
  `:id`, so listing, conversation and user identifiers are not collected.
- In development, metrics are written with `console.info`
  (`src/components/performance/report-web-vital.ts:45-48`).
- In production, the reporter sends a best-effort `navigator.sendBeacon` with a
  JSON string (CORS-safelisted `text/plain`) to
  `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`
  (`src/components/performance/report-web-vital.ts:50-63`). If the endpoint is
  not configured, or `sendBeacon` is unavailable, it returns without sending
  anything (`:52-58`). Transport failures are intentionally swallowed
  (`:64-66`): observability must not break the app.
- The optional endpoint is documented in `.env.example:19-25`; it is a public
  `NEXT_PUBLIC_*` value inlined at build time, never a secret.
- Behavior is covered by `src/components/performance/report-web-vital.test.ts`
  and `src/components/performance/web-vitals.test.tsx`.

The team currently monitors the application through Supabase. No SaaS APM,
error tracker or paid collector is configured, and this batch adds none.
`priority` on product images is a deliberate decision, not an oversight:
`src/features/products/components/product-image.tsx:29,63` passes it through,
and `src/features/products/components/detail/product-gallery.tsx:46` sets it
only for the active first image. The earlier audit decision to keep it out of
scope is recorded in `docs/plans/015-issue-24-performance-audit.md:9`.

## 2. Gaps and constraints

- No collector endpoint is configured, so production Web Vitals are not
  persisted anywhere; development console output is not a baseline.
- No dashboards, budgets, alerts or historical baseline exist for LCP/INP/CLS
  beyond what Supabase monitoring already provides.
- There is no Lighthouse CI or automated performance budget in the pipeline.
- Application errors are logged locally via `console.error` in feature
  services; there is no central error collector.
- Adding a collector, paid service, new environment variable or CI workflow
  requires explicit approval. Playwright E2E is approved in this batch only for
  the landing smoke test and mobile-menu focus trap under `e2e/` (owned by the
  other DEV); Cypress and any broader E2E expansion still require approval.
- Any future performance change (including changing `priority` behavior) must
  be justified by measured evidence, not by assumption.

## 3. Future issue specs (do not create now)

Specs below are for future approval only. No issue was created or updated in
this batch. Titles are in English per `docs/ai/workflow.md`; confirm prefixes
and labels with the repo owner before creating anything.

### AUDIT: Configure a Web Vitals collector and establish a baseline

- Prefix: `AUDIT` (`audit`) · Labels: `P1`, `performance`.
- Acceptance: a non-secret collector endpoint is set for production via the
  existing `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`; sanitized TTFB/FCP/LCP/CLS/INP
  events are visible in a dashboard; a baseline is recorded for key routes
  before any performance optimization is proposed. No new env var and no
  change to the sanitization contract.

### AUDIT: Add Lighthouse CI with performance budgets

- Prefix: `AUDIT` (`audit`) · Labels: `P3`, `performance`.
- Acceptance: an approved CI workflow runs Lighthouse on representative
  public routes; budgets for LCP, CLS, TTFB and total page weight are explicit
  and reviewed; failures report the measured regression. Requires explicit
  approval for new CI dependencies/workflows.

### SECURITY: Verify upload metadata and magic bytes server-side

- Prefix: `SECURITY` (`security`) · Labels: `P2`, `security`.
- Acceptance: listing, avatar and chat uploads are validated on the server
  against declared MIME type, magic bytes, size and dimensions; mismatches are
  rejected with existing pt-BR messages before Storage write. Client-side
  checks remain for UX only. Evidence: `docs/architecture/storage-policy-audit.md`.

### SECURITY: Add versioned MIME, size and path limits to product-images

- Prefix: `SECURITY` (`security`) · Labels: `P2`, `security`.
- Acceptance: a reviewed `migrations/0016_*.sql` (or later) sets bucket
  `file_size_limit` / `allowed_mime_types` and tightens object path shape for
  `product-images`; existing objects remain readable; rollback is documented.
  No dashboard-only changes and no edits to older migrations.

### DOC: Clean up stale audit documentation

- Prefix: `DOC` (`DOC`) · Labels: `P3`, `documentation`.
- Acceptance: audit docs that still describe pre-implementation state (for
  example entries in `docs/codebase-audit/` and plans marked pending) are
  reconciled with current code or explicitly marked historical; links to
  `docs/architecture/storage-policy-audit.md` and this file are checked for
  drift. No behavior change.
