# Web Vitals — indicative local baseline capture

Status: batch #99 reconciliation (2026-11-30). Documentation-only. This file
provides a repeatable local capture procedure and plumbing verification; it
does **not** claim a production baseline. See
`docs/architecture/observability.md` for the full instrumentation audit and the
delivered/blocked split for issue #99.

## 1. Purpose

Make Web Vitals measurement reproducible without adding a collector: anyone
can capture an indicative local sample for TTFB/FCP/LCP/CLS/INP on key public
routes, record the context needed to interpret it, and hand it to the team
before any optimization is proposed. Decision D4 applies: no performance code
change without measured evidence, and local indicative samples are not
evidence for production regressions.

## 2. Scope and constraints

- In scope: the existing hook/reporting path, local browser console capture,
  recording template, sanitized example payload, and plumbing verification.
- Out of scope: configuring a collector or dashboard, setting an endpoint
  value, deploying, adding secrets, adding env vars, changing CI or
  dependencies, adding E2E performance tests, and changing performance code.
- No paid SaaS/APM is configured or adopted here.
- `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` is the only existing contract and is a
  **public, non-secret** value inlined at build time. No credentials belong in
  the endpoint URL or in request headers. It is not set in this batch.
- Examples in this document are sanitized: pathname only, UUIDs replaced by
  `:id`, with no query string, hash, token, JWT, raw log or endpoint credential.

## 3. Instrumentation summary (evidence)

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
- Development logs via `console.info("[web-vitals]", payload)` at `:45-48`.
  Production sends a best-effort `navigator.sendBeacon` JSON string (CORS-safelisted
  `text/plain`) to `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` at `:50-63`; with no
  endpoint, no beacon is sent (`:52-58`), and transport failures are swallowed
  (`:64-66`) so observability never breaks the app.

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

## 6. Local indicative evidence captured in this batch

Verification of the plumbing only:

```
bun run test -- src/components/performance/report-web-vital.test.ts src/components/performance/web-vitals.test.tsx
→ Test Files 2 passed (2); Tests 7 passed (7); Vitest v5.1.0
```

These tests cover development logging, production beacon with/without an
endpoint, transport failure, URL sanitization, ignored metrics and the stable
callback. They confirm the instrumentation is intact; they produce no metric
values. No browser capture was run in this documentation-only lane, so no
numbers are reported and no production baseline is claimed.

## 7. Blocked: collector/dashboard and production baseline

**BLOQUEADO: sem endpoint não-secreto aprovado em
`NEXT_PUBLIC_WEB_VITALS_ENDPOINT`, o beacon de produção não executa; não há
eventos em painel/coletor nem baseline de produção. O critério de
visibilidade no dashboard/coletor permanece não atendido e não deve ser
marcado como concluído.**

To unblock: approve a non-secret endpoint using the existing public contract
(no credentials in URL or headers), set it before the production build, assign
a dashboard owner, and confirm sanitized TTFB/FCP/LCP/CLS/INP events from key
routes are visible there. Record the production baseline before proposing any
optimization. Until then, both the collector-visibility and baseline acceptance
criteria of issue #99 remain unchecked.

## 8. Related documents

- `docs/architecture/observability.md` — instrumentation audit, sanitization
  contract and delivered/blocked split.
- `docs/plans/015-issue-24-performance-audit.md` — original Web Vitals
  implementation plan and decisions.
- `.env.example:19-25` — existing optional, non-secret endpoint contract.
