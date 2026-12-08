# ADR-0016: Pause Web Vitals collection

## Status

Accepted

## Date

2026-12-07

## Context

Issue #118 records that `POST /api/observability/web-vitals` validates the
`Origin` header, a 2 KB body limit and a metric allowlist, but `Origin` is
forgeable by any non-browser client. A client can therefore post fabricated
events in volume and grow `public.web_vital_events` without bound, creating
cost and noise. The 100-request / 60-second Vercel Firewall rule for the route
is staged in log-only mode: it records over-limit traffic but does not block it.

There is also no reader: no dashboard or service consumes the table, so the
collected data has no defined use. Keeping the collector running means
maintaining code and infrastructure without a return (ADR-0006). The existing
write path uses the server-only service-role credential, so authorization
remains a server boundary (ADR-0003), but that does not protect against an
authenticated-at-the-application-level flood of valid-looking events.

## Decision

- Pause collection at both ends until a reader and enforced abuse protection
  exist. The Route Handler always returns `410` with
  `{ ok: false, code: "paused" }` and `Cache-Control: no-store`. It does not
  inspect headers or body, does not read the request text, does not check
  environment variables and never calls the service-role client or inserts.
- The browser reporter keeps its `(metric) => void` signature, the
  TTFB/FCP/LCP/CLS/INP allowlist, URL sanitization and the development
  `console.info("[web-vitals]", payload)`. In production it returns before
  resolving `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` and before `sendBeacon`; no new
  variable is introduced and no error is thrown.
- Preserve `public.web_vital_events`, any existing data,
  `migrations/0017_web_vital_events.sql`, `SUPABASE_SERVICE_ROLE_KEY` and the
  `.env.example` variables. No migration, schema change, data write or
  Supabase MCP access is part of this decision (ADR-0007). The endpoint
  variable stays documented as ignored while collection is paused.
- Record the pause in `docs/architecture/observability.md` and
  `docs/architecture/web-vitals-baseline.md`. No new production baseline is
  claimed; the local console procedure remains indicative only.

## Alternatives Considered

### Protect the route with rate limit and define a reader

- Pros: collection continues; a dashboard could consume trusted events.
- Cons: requires enforced Firewall rules (not just log-only), a key/rate-limit
  design, an agreed reader and operational ownership before the data is
  useful. A forged `Origin` remains a weak boundary.
- Rejected for now: cost and scope are not justified without a defined reader.

### Keep collection as it is

- Pros: no code change.
- Cons: unbounded inserts from forged requests, contaminated future analysis
  and maintenance without value.
- Rejected: issue #118 explicitly asks for protection or a recorded pause.

## Consequences

- Production receives no new Web Vitals events; existing rows remain readable
  only through owner-authorized Supabase access.
- The collector contract is an explicit `410` instead of validation errors,
  so clients that still send beacons get a deterministic, cache-free answer.
- Development diagnostics and the sanitization contract are unchanged, so
  local, indicative capture remains available.
- Re-enabling collection requires a new ADR covering enforced abuse protection
  and a defined reader; it must not be a configuration-only flip.

## Rollback

Revert the Route Handler and reporter changes on this branch (or restore them
from the pre-pause commit) and reverse the documentation entries. No data or
migration rollback is needed: the table, migrations and service-role helper
were never changed. Keep the issue #118 risk and ADR-0007 constraints in view
before re-enabling any writes.

## References

- Issue #118 — coletor sem autenticação, rate limit e leitor.
- [ADR-0003: Supabase with RLS as the authorization boundary](0003-supabase-with-rls-as-authorization-boundary.md)
- [ADR-0006: Explicit MVP scope exclusions](0006-mvp-scope-exclusions.md)
- [ADR-0007: Read-only, project-scoped Supabase MCP](0007-read-only-project-scoped-supabase-mcp.md)
- [Plan 033: Issue #118 — pause Web Vitals](../plans/033-issue-118-pause-web-vitals.md)
