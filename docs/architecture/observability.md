# Observability and performance

Status (07/12/2026): **Web Vitals collection is paused** (issue #118,
ADR-0016). The browser reporter no longer sends beacons in any environment;
it keeps development console logging and sanitization. `POST
/api/observability/web-vitals` now returns `410` with
`{ ok: false, code: "paused" }`, `Cache-Control: no-store`, without reading
headers/body or touching Supabase. There is no reader for
`web_vital_events`; the table, existing data and migrations were preserved.
Sections 1–3 below describe the pre-pause #99 implementation as history.

## Histórico — issue #99 (2026-12-02, antes da pausa)

Status histórico: issue #99 implementation reconciliation (2026-12-02). The
existing Web Vitals plumbing was covered by an internal Supabase-backed
collector. No paid APM or paid service was added. The collector required
`SUPABASE_SERVICE_ROLE_KEY` as a server-only deployment secret. Decision D4
applies: no performance change without measured evidence.

## 1. Instrumented state (historical)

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
  `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`, or the internal collector default when no
  endpoint override is configured
  (`src/components/performance/report-web-vital.ts:50-63`). If `sendBeacon` is
  unavailable, it returns without sending anything (`:52-58`). Transport
  failures are intentionally swallowed (`:64-66`): observability must not
  break the app.
- The optional endpoint is documented in `.env.example:19-26`; it is a public
  `NEXT_PUBLIC_*` value inlined at build time, never a secret. The internal
  same-origin collector is the default when no explicit endpoint is set.
- Behavior is covered by `src/components/performance/report-web-vital.test.ts`
  (dev logging, production beacon with/without an endpoint, transport failure,
  sanitization, ignored metrics), `src/components/performance/web-vitals.test.tsx`
  (single stable callback, no rendered DOM), and
  `src/app/api/observability/web-vitals/route.test.ts` (payload validation,
  origin checks, sanitization and persistence). The focused suite passes 3
  files / 16 tests.
- The reproducible local capture procedure and its limits are recorded in
  `docs/architecture/web-vitals-baseline.md`.

The team currently monitors the application through Supabase. No SaaS APM,
error tracker or paid collector is configured, and this batch adds none.
`priority` on product images is a deliberate decision, not an oversight:
`src/features/products/components/product-image.tsx:29,63` passes it through,
and `src/features/products/components/detail/product-gallery.tsx:46` sets it
only for the active first image. The earlier audit decision to keep it out of
scope is recorded in `docs/plans/015-issue-24-performance-audit.md:9`.

## 2. Gaps and constraints (historical)

- The internal collector route and migration are implemented, but
  `migrations/0017_web_vital_events.sql` has not been applied to any
  environment as part of this implementation. The route stores events only
  after the migration exists.
- Public table inserts are not granted. The collector uses
  `SUPABASE_SERVICE_ROLE_KEY` on the server only; the secret must be configured
  in each approved deployment environment before collection can work.
- The application checks the browser `Origin`, but this is not an
  abuse-prevention control against a direct client that can forge the header.
  A Vercel Firewall rate-limit rule is staged in log-only mode and must be
  published and reviewed before production collection.
- No historical production baseline exists until the migration is applied,
  production is deployed, and representative key routes are sampled.
- No dashboard view or automated baseline budget is provisioned yet; Supabase
  table/SQL access remains the approved owner-operated view.
- There is no Lighthouse CI or automated performance budget in the pipeline.
- Application errors are logged locally via `console.error` in feature
  services; there is no central error collector.
- Adding a paid service, new public endpoint variable or CI workflow requires
  explicit approval. The server-only `SUPABASE_SERVICE_ROLE_KEY` must be
  configured before enabling persistence. Playwright E2E is approved in this
  batch only for
  the landing smoke test and mobile-menu focus trap under `e2e/` (owned by the
  other DEV); Cypress and any broader E2E expansion still require approval.
- Any future performance change (including changing `priority` behavior) must
  be justified by measured evidence, not by assumption.

## 3. Issue #99 — delivered vs pending (historical)

Reconciliation of `FEAT: Configure Web Vitals collector and establish
performance baseline` (#99). The route, migration and reporter fallback are
implemented on the feature branch. No SaaS or dependency was added. The
server-only service-role secret and Vercel Firewall log rule require
environment-owner setup before production use.

**Delivered / verified**

- Instrumentation intact: hook registration, stable callback, root layout
  mount and the TTFB/FCP/LCP/CLS/INP set, as cited in section 1. Reporter and
  hook tests pass (2 files / 7 tests).
- Sanitization contract unchanged: pathname only, UUIDs replaced by `:id`,
  no query string, hash, token or credential in the payload. No PII is sent.
- Contract and limits documented: `.env.example:19-25` already describes the
  optional public endpoint; `docs/architecture/web-vitals-baseline.md` records
  the reproducible local capture procedure and what must be recorded. The
  local console output is indicative only, not a production baseline.

**Blocked — acceptance criteria not met**

- Sanitized TTFB/FCP/LCP/CLS/INP events visible in an approved
  collector/dashboard: **PENDING: the Route Handler and migration are
  implemented, but the migration must be applied by the environment owner and
  the application deployed before events become visible in Supabase.**
- Baseline for key routes before optimization: blocked for the same reason.
  The local procedure can produce indicative samples only; no production
  baseline exists, and no optimization may be justified by those samples.
- Collector configuration and dashboard ownership: `@ruanvalente` is the
  owner. `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` is a public contract, not a secret:
  no credentials belong in its URL or in request headers. The server-only
  `SUPABASE_SERVICE_ROLE_KEY` must be configured separately; no SaaS/APM is
  configured or adopted here.
- Abuse protection is also pending: a Vercel Firewall rule scoped to
  `POST /api/observability/web-vitals` is staged in log-only mode. Review
  production traffic before enforcing a per-IP rate limit and relying on
  events as a baseline.

## 4. Future issue specs (do not create now)

Specs below are for future approval only. No issue was created or updated in
this batch. Titles are in English per `docs/ai/workflow.md`; confirm prefixes
and labels with the repo owner before creating anything.

### AUDIT: Configure a Web Vitals collector and establish a baseline

- Prefix: `AUDIT` (`audit`) · Labels: `P1`, `performance`.
- Acceptance: the same-origin collector is available in production; the
  server-only `SUPABASE_SERVICE_ROLE_KEY` is configured; the Vercel Firewall
  rule is published and reviewed;
  `migrations/0017_web_vital_events.sql` is applied; sanitized
  TTFB/FCP/LCP/CLS/INP events are visible in the owner-operated Supabase
  dashboard; a baseline is recorded for key routes before any performance
  optimization is proposed. No new public endpoint variable and no change to
  the sanitization contract. Tracks open issue #99; pending migration,
  deployment and Firewall evidence.

### AUDIT: Add Lighthouse CI with performance budgets

- Prefix: `AUDIT` (`audit`) · Labels: `P3`, `performance`.
- Acceptance: an approved CI workflow runs Lighthouse on representative
  public routes; budgets for LCP, CLS, TTFB and total page weight are explicit
  and reviewed; failures report the measured regression. Requires explicit
  approval for new CI dependencies/workflows.

### SECURITY: Verify upload metadata and magic bytes server-side (#101)

- Prefix: `SECURITY` (`security`) · Labels: `P2`, `security`.
- Status: **implementado na lane #101 (branch `fix/issue-101-server-side-upload-validation`)**, pendente de review/QA/merge conforme fluxo. Plano: `docs/plans/025-issue-101-server-side-upload-validation.md`; decisão: `docs/adr/0009-server-side-upload-validation.md`.
- Acceptance (reconciliado): listing, avatar and chat uploads are validated on
  the server against declared MIME type, magic bytes, effective size and
  dimensions; mismatches are rejected with existing pt-BR messages before the
  Storage write, through `POST /api/uploads/{listings,avatar,chat}`. The chat
  route checks `is_conversation_participant` before the write, and every path
  comes from the server-side session (`auth.uid()`). Client-side checks remain
  UX only. No migration, bucket or policy changed; legacy direct Storage
  uploads remain possible (A9). For `product-images`, the bypass was closed
  later by #129 (migration 0024): direct INSERT/UPDATE writes are denied and
  the listings route writes with the service-role client.
- Observability: rejeições logam
  `console.warn("[uploads] rejected", { flow, code, byteLength })`; falhas 5xx
  logam `console.error("[uploads] failed", { flow, code, status, byteLength })`.
  `byteLength` é o tamanho efetivo (ou declarado, antes da leitura) e é omitido
  quando desconhecido. Nunca são logados nome de arquivo, path, uid, bytes,
  headers ou a mensagem crua do Supabase. O `code` interno não vai para a UI.
  Evidence: `docs/architecture/storage-policy-audit.md` §6.

### SECURITY: Add versioned MIME, size and path limits to product-images (#102)

- Prefix: `SECURITY` (`security`) · Labels: `P2`, `security`.
- Status: **implementado na lane #102 (branch `fix/issue-102-product-images-bucket-limits`, migration `0016_product_images_bucket_limits.sql`)**, pendente de review/QA/merge conforme fluxo. Nenhuma migration foi aplicada em ambiente remoto por esta lane.
- Acceptance (reconciliado): migration versionada idempotente define
  `file_size_limit = 5242880` e `allowed_mime_types =
  ['image/jpeg','image/jpg','image/png','image/webp']`, mantém `public = true`,
  recria policies de Storage para `product-images` com shape restrito em
  INSERT/UPDATE, mantém SELECT público bucket-wide e DELETE owner-folder para
  cleanup legado. Objetos válidos existentes permanecem legíveis; rollback por
  migration forward documentado. Sem edição de migrations antigas e sem
  dashboard-only/MCP write.

### DOC: Clean up stale audit documentation

- Prefix: `DOC` (`DOC`) · Labels: `P3`, `documentation`.
- Acceptance: audit docs that still describe pre-implementation state (for
  example entries in `docs/codebase-audit/` and plans marked pending) are
  reconciled with current code or explicitly marked historical; links to
  `docs/architecture/storage-policy-audit.md` and this file are checked for
  drift. No behavior change.
