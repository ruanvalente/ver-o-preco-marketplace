# Observability and performance

Status: batch #99 reconciliation (2026-11-30). Documentation-only: the Web
Vitals plumbing was audited and its focused tests were re-run; no performance
code was changed, no collector was configured and no environment variable was
added. Decision D4 applies: no performance change without measured evidence.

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
  (dev logging, production beacon with/without endpoint, transport failure,
  sanitization, ignored metrics) and `src/components/performance/web-vitals.test.tsx`
  (single stable callback, no rendered DOM). Batch #99 re-ran both files:
  `bun run test -- src/components/performance/report-web-vital.test.ts src/components/performance/web-vitals.test.tsx`
  → 2 files / 7 tests passed. No behavior change was needed.
- The reproducible local capture procedure and its limits are recorded in
  `docs/architecture/web-vitals-baseline.md`.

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

## 3. Issue #99 — delivered vs blocked (batch #99)

Reconciliation of `FEAT: Configure Web Vitals collector and establish
performance baseline` (#99). No endpoint, collector, dashboard, deploy,
migration, secret, new env var or dependency was added in this batch.

**Delivered / verified**

- Instrumentation intact: hook registration, stable callback, root layout
  mount and the TTFB/FCP/LCP/CLS/INP set, as cited in section 1. Focused tests
  pass (2 files / 7 tests).
- Sanitization contract unchanged: pathname only, UUIDs replaced by `:id`,
  no query string, hash, token or credential in the payload. No PII is sent.
- Contract and limits documented: `.env.example:19-25` already describes the
  optional public endpoint; `docs/architecture/web-vitals-baseline.md` records
  the reproducible local capture procedure and what must be recorded. The
  local console output is indicative only, not a production baseline.

**Blocked — acceptance criteria not met**

- Sanitized TTFB/FCP/LCP/CLS/INP events visible in an approved
  collector/dashboard: **BLOQUEADO: sem endpoint não-secreto aprovado em
  `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`, o beacon de produção não executa; não há
  eventos em painel/coletor nem baseline de produção. O critério de
  visibilidade no dashboard/coletor permanece não atendido e não deve ser
  marcado como concluído.**
- Baseline for key routes before optimization: blocked for the same reason.
  The local procedure can produce indicative samples only; no production
  baseline exists, and no optimization may be justified by those samples.
- Collector configuration and dashboard ownership: pending approval of a
  non-secret endpoint and a responsible owner. `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`
  is a public contract, not a secret: no credentials belong in its URL or in
  request headers. No new env var is needed, and no SaaS/APM is configured or
  adopted here.

## 4. Future issue specs (do not create now)

Specs below are for future approval only. No issue was created or updated in
this batch. Titles are in English per `docs/ai/workflow.md`; confirm prefixes
and labels with the repo owner before creating anything.

### AUDIT: Configure a Web Vitals collector and establish a baseline

- Prefix: `AUDIT` (`audit`) · Labels: `P1`, `performance`.
- Acceptance: a non-secret collector endpoint is set for production via the
  existing `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`; sanitized TTFB/FCP/LCP/CLS/INP
  events are visible in a dashboard; a baseline is recorded for key routes
  before any performance optimization is proposed. No new env var and no
  change to the sanitization contract. Tracks open issue #99; blocked as
  described in section 3.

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
  uploads remain possible (A9).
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
