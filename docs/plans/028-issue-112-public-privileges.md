# Issue #112 — explicit public privileges

## Scope

Version the effective access matrix for the nine application tables and the
category-count view in a new migration. Remove the E2E-only default ACL
bootstrap once a fresh local database passes without it. Do not change
policies, functions, Storage, Realtime or remote databases.

## Evidence and decisions

- `migrations/0002`–`0017` define UUID primary keys (`gen_random_uuid()`),
  no application-owned sequences. Check the local catalog after reset.
- Favorites use `upsert(..., ignoreDuplicates: true)`, equivalent to
  `ON CONFLICT DO NOTHING`; no UPDATE privilege or UPDATE RLS policy is needed.
- Chat grants remain SELECT/INSERT on both tables and column-only UPDATE
  (`read_at`) on messages. Web vitals are inserted server-side with service role.
- Explicitly revoke PUBLIC and API-role table ACLs before granting required
  operations; this also corrects overly broad hosted defaults. Do not alter
  default ACLs: future objects require a migration-local review and owners may
  differ across environments.
- Preserve existing function EXECUTE grants and RLS policies.
- Public catalog pages previously queried `favorites` even without a session.
  Their service now returns an empty selection to anonymous visitors before
  issuing a query; authenticated reads remain protected by RLS.
- Skills: `supabase-postgres-best-practices`, `supabase`. MCP writes not used.

## Acceptance

Given a fresh local Supabase from versioned migrations alone, when anonymous
and authenticated roles access the catalog, only intended SELECTs succeed.
When an authenticated buyer saves a favorite or chats, their own operations
succeed but cross-user access and unauthorized writes fail. When web vitals are
inserted server-side, service role can INSERT but neither browser role can.
The E2E harness must not copy an ACL bootstrap. Run infra, typecheck, lint,
unit tests, build and E2E; verify local catalog ACLs and sequence inventory.

## Local verification

Fresh local reset applied migration 0018 with no E2E ACL bootstrap. Catalog
inspection found nine `public` tables, one category-count view, zero `public`
sequences, all application tables with RLS enabled, and the expected effective
ACLs (including only column-level `read_at` UPDATE on `messages`).
API tests verified role-based positive and negative reads/writes. Playwright
serial execution (`--workers=1`) passed 12/12 in Chromium and mobile Chromium.
The initial default four-worker E2E run failed on login/favorites with delayed
login and intermittent PostgREST schema-cache errors. The seed now creates
four distinct buyer/seller/product namespaces, keyed by Playwright's stable
`parallelIndex` (not its restartable `workerIndex`). This is a local
pre-rollout check only: no hosted migration has been applied or verified.
PostgREST PGRST002, if it persists after isolation, requires a separate
infrastructure/cache investigation and must not be treated as an ACL failure.
Initial four-worker runs also exposed slow streaming dashboard/menu hydration;
the focused UI assertions now wait for the interactive state rather than
assuming it is available immediately after the route URL changes.
After worker isolation, a four-worker dev-server run still emitted PGRST002
(`Could not query the database for the schema cache. Retrying.`) and failed
3 of 12 browser checks. This is tracked as local API/cache or resource
contention, separately from the SQL privilege matrix (which passed locally).
The Playwright web server now builds and starts Next.js in production mode
for both local and CI E2E, eliminating dev compilation as a confounder.
The first default four-worker run against this production server passed
12/12 without PGRST002. The corresponding PostgreSQL ACL matrix and the
rolled-back service-role INSERT also passed in that same disposable stack.
A repeat run passed 11/12: the remaining login test captured the form still
in its `Entrando...` pending state at the previous five-second navigation
assertion. Navigation and asynchronous feedback assertions now use a bounded
20-second wait; failures are not retried or suppressed.
A later 11/12 run exposed a separate real race: the favorite button changes
its label optimistically before its server action finishes. Navigating to the
saved list on the label alone can outrun the write. The E2E now waits for
`aria-busy="false"` on the updated button before leaving the catalog.
The next run passed 12/12, but another passed only 8/12: the login route
returned its generic application error under load, while both direct Auth API
logins in the ACL suite returned HTTP 200 and favorite INSERTs returned HTTP
201. There was no PGRST002 in that run. The remaining intermittent UI/Auth
failure is not evidence of an ACL/RLS regression; the default E2E gate must
remain marked failing until this separate runtime issue is resolved.
The local SQL check (`scripts/e2e/privileges.sql`) asserts the effective
table-operation matrix for `anon`, `authenticated` and `service_role`, checks
the message column grant and rolls back a service-role telemetry INSERT; the
service-role credential is never provided to Playwright. The E2E API suite
checks owner writes, conflict handling and cross-user RLS isolation.
