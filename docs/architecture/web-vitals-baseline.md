# Web Vitals — indicative local baseline capture

Status (07/12/2026): collection is paused (issue #118, ADR-0016). The local
console procedure below remains **indicative only**: it produces no new
baseline, and no production events are collected while the reporter sends no
beacons and the route returns `410`. The production steps in section 7 describe
the pre-pause #99 plan and are not active. See
`docs/architecture/observability.md` for the dated pause entry and the
historical #99 audit.

Status histórico (2026-12-02): issue #99 implementation reconciliation. This
file provides a repeatable local and production capture procedure; it does
**not** claim a production baseline until Supabase migration and deployment
steps are completed.

## 1. Purpose

Make local Web Vitals measurement reproducible independently of the production
collector: anyone can capture an indicative sample for TTFB/FCP/LCP/CLS/INP on
key public routes, record the context needed to interpret it, and hand it to
the team before any optimization is proposed. Decision D4 applies: no
performance code change without measured evidence, and local indicative
samples are not evidence for production regressions.

## 2. Scope and constraints

- In scope: the existing hook/reporting path, local browser console capture,
  recording template, sanitized example payload, and collector plumbing
  verification.
- Out of scope for local capture: configuring external SaaS/dashboard services,
  setting an external endpoint value, deploying, adding secrets, adding env
  vars, changing CI or dependencies, adding E2E performance tests, and
  changing performance code.
- No paid SaaS/APM is configured or adopted here.
- `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` is the only existing contract and is a
  **public, non-secret** value inlined at build time. No credentials belong in
  the endpoint URL or in request headers. It is not set in this batch.
- Examples in this document are sanitized: pathname only, UUIDs replaced by
  `:id`, with no query string, hash, token, JWT, raw log or endpoint credential.

## 3. Instrumentation summary (historical, pre-pause)

- `src/components/performance/web-vitals.tsx:3-12` registers
  `useReportWebVitals` from `next/web-vitals` with a module-level callback
  (`:7-9`), so the hook keeps a stable reference. The component renders nothing.
- `src/app/layout.tsx:4,35` mounts `<WebVitals />` in the root layout, so every
  page is covered.
- `src/components/performance/report-web-vital.ts:5` tracks exactly `TTFB`,
  `FCP`, `LCP`, `CLS` and `INP`; other names are ignored at `:33-35`.
- The payload at `src/components/performance/report-web-vital.ts:37-43` carries
  only `name`, `value`, `rating`, `navigationType` and the sanitized
  `navigationURL`. Sanitization at `:6-23` keeps the `pathname`, drops query
  and hash, and replaces UUIDs with `:id`.
- **Histórico (#99, antes da pausa):** development logged via
  `console.info("[web-vitals]", payload)`; production sent a best-effort
  `navigator.sendBeacon` JSON string (CORS-safelisted `text/plain`) to
  `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` or the internal collector default. Those
  line numbers no longer exist after ADR-0016. Current code logs at
  `src/components/performance/report-web-vital.ts:50` and returns in
  production at `:45-48`, before resolving an endpoint or calling
  `sendBeacon`.

## 4. Reproducible local capture procedure

1. From the repository root on the branch/commit being assessed, start the
   existing dev server with `bun run dev` (`package.json:6`) and open
   `http://localhost:3000`. No `.env.local` edit is needed: the development
   path logs to the console and never reads the production endpoint.
2. Open the browser DevTools Console **before** the first navigation and keep
   it open. Filter for `[web-vitals]`; emissions arrive after load/interaction.
3. Sample these public routes with a cold load, then a hard reload:
   `/` (home), `/about`, `/products`, and a product detail `/products/:id`
   when a listing is available. For INP, interact after load (for example,
   open a product from the catalog); record the `navigationType` printed with
   each payload.
4. Copy each emitted payload as-is into the record. Record only the sanitized
   `navigationURL` value shown in the console; never reconstruct a full URL.
5. Repeat the same route/context at least three times if a distribution is
   wanted; label the result "indicative local", not a baseline.
6. Store notes in the team's normal documentation location. Do not paste raw
   logs, tokens, JWTs or endpoint configuration into the notes.

## 5. What to record

| Field | What to write |
| --- | --- |
| Date/time | Local timestamp of the capture session |
| Branch / commit | `git branch --show-current` and `git rev-parse --short HEAD` |
| Browser | Browser name and version |
| Viewport | Width × height used for the session |
| Network conditions | Throttling profile or "none"; cold vs warm load |
| Route | Sanitized pathname from the payload |
| Metric | One of TTFB, FCP, LCP, CLS, INP |
| Value | The measured `value` printed in the console |
| Rating | `good`, `needs-improvement` or `poor` |
| Navigation type | `navigate`, `reload`, `back_forward` or `prerender` |
| Sanitized navigation URL | The `navigationURL` field exactly as logged |

### Sanitized example payload — shape only, not a measurement

```json
{
  "name": "LCP",
  "value": "<measured number>",
  "rating": "<good|needs-improvement|poor>",
  "navigationType": "navigate",
  "navigationURL": "/products/:id"
}
```

Placeholders above are intentionally not numbers: no metric value was captured
in this documentation-only batch. The real console output replaces them, and
`navigationURL` stays pathname-only with record ids masked as `:id`.

## 6. Local indicative evidence captured in this batch (historical, #99)

Verification of the plumbing only:

```
bun run test -- src/components/performance/report-web-vital.test.ts src/components/performance/web-vitals.test.tsx
→ Test Files 2 passed (2); Tests 7 passed (7); Vitest v5.1.0
```

The command above is kept as #99 historical evidence. The current reporter
suite — `src/components/performance/report-web-vital.test.ts:40-53` (dev log),
`:55-72` (no production beacon with or without an endpoint), `:74-83`
(sanitization) and `:85-92` (allowlist), plus
`src/components/performance/web-vitals.test.tsx` (stable callback) — covers
development logging, sanitization, allowlist and the absence of a production
beacon. It confirms the paused behavior; it produces no metric values. No
browser capture was run in this documentation-only lane, so no numbers are
reported and no production baseline is claimed.

## 7. Internal collector and production baseline (historical, pre-pause)

The approved internal collector uses:

- `POST /api/observability/web-vitals`
- `/api/observability/web-vitals` by default; `NEXT_PUBLIC_WEB_VITALS_ENDPOINT`
  can optionally override the destination
- `public.web_vital_events` in the existing Supabase project
- `@ruanvalente` as the dashboard owner

Apply `migrations/0017_web_vital_events.sql` through the approved repository
migration workflow for each environment. Do not apply it through MCP or to
production without the required owner approval. Configure
`SUPABASE_SERVICE_ROLE_KEY` as a server-only deployment secret; never add a
`NEXT_PUBLIC_` prefix. Before relying on the events for a production baseline,
publish and review the staged Vercel Firewall rule for
`POST /api/observability/web-vitals`.
The rule uses a 100-request, 60-second per-IP threshold and logs over-limit
traffic without blocking it. Review production traffic before changing the
over-limit action to `429`. After deployment, verify events with an
owner-authenticated Supabase query. The table has RLS enabled and no public
read grant.

Example aggregate query:

```sql
select
  name,
  rating,
  count(*) as event_count,
  round(avg(value)::numeric, 2) as avg_value,
  round(percentile_cont(0.75) within group (order by value)::numeric, 2) as p75
from public.web_vital_events
where created_at >= now() - interval '7 days'
group by name, rating
order by name, rating;
```

Do not store or export user identifiers, raw URLs, query strings, cookies,
tokens or endpoint credentials.

## 8. Related documents

- `docs/architecture/observability.md` — instrumentation audit, sanitization
  contract and delivered/blocked split.
- `docs/plans/015-issue-24-performance-audit.md` — original Web Vitals
  implementation plan and decisions.
- `.env.example:19-25` — existing optional, non-secret endpoint contract.
