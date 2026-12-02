# Plan: Issue #99 - Supabase Web Vitals collector

## Context

- Issue: `#99 FEAT: Configure Web Vitals collector and establish performance baseline`
- Base: `develop`
- Branch: `feat/issue-99-web-vitals-supabase`
- The existing browser reporter and sanitization contract are already implemented.
- The approved implementation strategy uses the existing Supabase project and a same-origin Next.js Route Handler. It adds no SaaS or paid dependency; the server-only `SUPABASE_SERVICE_ROLE_KEY` must be configured for writes.

## Scope

- Add `src/app/api/observability/web-vitals/route.ts`.
- Validate same-origin requests, payload shape, metric allowlist, numeric bounds and body size.
- Persist sanitized events in a dedicated `public.web_vital_events` table.
- Add a versioned migration with RLS, insert grants, constraints and indexes.
- Configure Vercel Firewall protection for the collector before relying on production events.
- Use `SUPABASE_SERVICE_ROLE_KEY` only in the server-side collector; do not grant public table inserts.
- Default `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` to the internal `/api/observability/web-vitals` route when not explicitly configured.
- Preserve pathname-only and UUID-masked reporting behavior.
- Add route/reporting tests and update observability/baseline documentation.

## Out of scope

- External SaaS/APM integration.
- New public endpoint variables.
- Performance code changes without baseline evidence.
- Production Supabase migration application by this agent.
- Production deployment or environment configuration outside the repository.

## Implementation

1. Route Handler:
   - Receive the JSON-serialized `text/plain` payload sent by `sendBeacon`.
   - Reject divergent `Origin`, oversized or malformed payloads.
   - Accept only `TTFB`, `FCP`, `LCP`, `CLS`, `INP`.
   - Store only name, value, rating, navigation type and sanitized navigation URL.
   - Insert through a server-only service-role client; reject browser exposure of the secret.

2. Migration:
   - Create `web_vital_events`.
   - Enable RLS.
   - Add check constraints for the metric, rating, navigation type and bounded value.
   - Revoke table privileges from `anon` and `authenticated`.
   - Grant insert-only access to `service_role`; do not expose table reads publicly.
   - Add indexes for time and metric queries.

3. Reporter:
   - Keep the existing payload and sanitizer.
   - Use `/api/observability/web-vitals` as the default same-origin collector.
   - Continue to swallow transport failures.

4. Baseline:
   - Document dashboard ownership and the SQL used to inspect production samples.
   - Record the baseline only after the migration is applied and the route is deployed.
   - Do not claim a local browser result as a production baseline.

## Security

- Sanitized payload has no query string, hash or raw UUID.
- Route rejects cross-origin requests.
- The `Origin` check is not an abuse-prevention boundary; a client can forge the header. A Vercel Firewall per-IP limit remains a production prerequisite.
- RLS is enabled and `anon`/`authenticated` have no table privileges.
- Only the server-side collector uses the service-role key to insert.
- The service-role key is never sent to the browser or committed.

## Validation

- Focused reporter and route tests.
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run build`
- E2E smoke if the route or public layout behavior warrants it.

## Delivery status

- Implementation completed on the feature branch.
- Migration application and production deployment remain user-owned gates.
- A Vercel Firewall rule is staged in log-only mode. The project owner must publish it, review traffic, and explicitly approve enforcement before production relies on the metrics.
- The project owner must configure `SUPABASE_SERVICE_ROLE_KEY` as a server-only deployment secret before enabling the collector.
- Baseline recording remains blocked until migration/deployment evidence exists.
