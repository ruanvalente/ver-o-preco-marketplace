# ADR-0012: Remove redundant `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY` from migration 0007

## Status

Accepted

## Date

2026-12-04

## Context

Issue #144: the `live-policies` job of PR #138 (issue #117) provisions
the local Supabase stack with the migrations intact and failed before
any test ran, applying `migrations/0007_chat.sql`:

```
ERROR: must be owner of table messages (SQLSTATE 42501)
At statement: 32
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY
```

`realtime.messages` is owned by the internal role
`supabase_realtime_admin`; the `postgres` role is not a member of it
and is not a superuser, so the statement fails on every Supabase
project, local or hosted. The E2E job worked around it by stripping
exactly that line from a disposable copy of the migration
(`E2E_SUPABASE_SKIP_REALTIME_RLS_ENABLE=1`,
`scripts/e2e/supabase.sh`, `prepare_ci_migration_copy`); the
`live-policies` job keeps the migrations intact on purpose and broke
there, exposing the latent incompatibility.

The two `CREATE POLICY` statements on `realtime.messages` in the same
migration do apply as `postgres`: the `supautils` extension delegates
policy statements on a fixed list of tables the role does not own, and
`realtime.messages` is on that list. The delegation covers policy
statements only; `ALTER TABLE` is still refused.

Supabase's own troubleshooting for this exact error states that RLS is
already enabled on `realtime.messages` (the realtime extension enables
it) and that the fix is to remove the `ALTER TABLE` line, keep the
policies, and check that RLS is on by reading the catalog instead of
setting it. The repository already documented the same fact in
`docs/architecture/e2e.md`: the table already has RLS enabled and the
CLI cannot alter it.

## Decision

- Remove the `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;`
  line from `migrations/0007_chat.sql`, leaving an explanatory comment
  in its place. The two `CREATE POLICY` statements on
  `realtime.messages` are unchanged.
- Delete the strip: remove `prepare_ci_migration_copy` from
  `scripts/e2e/supabase.sh` and the
  `E2E_SUPABASE_SKIP_REALTIME_RLS_ENABLE` variable from the E2E job in
  `.github/workflows/ci.yml`. Migrations are copied verbatim to the
  ephemeral workspace in both jobs. Update the infra harness test
  (`scripts/e2e/supabase.test.sh`) to assert the statement is absent
  from the copy and from the versioned migration, and that no strip
  variable remains in `ci.yml`.
- Prove RLS is enabled by reading the catalog, not by setting it:
  `scripts/e2e/live-policies.sql` (PR #138) already asserts
  `relrowsecurity` on `realtime.messages`.
- Record the file-only correction in `docs/migrations-applied.md`
  (0007 row) and in `docs/architecture/e2e.md`.

## Alternatives Considered

### Apply the statement as the table owner, in a privileged post-step
- Pros: keeps the migration file untouched; matches the solution first
  proposed in #144.
- Cons: the statement is redundant — RLS is already enabled on the
  table — so a privileged step adds a moving part to prove a no-op.
  It needs `docker exec` as a superuser role from CI, with container
  naming and trust-auth assumptions, and it must run after
  `supabase db reset` (which re-applies the migrations and would wipe
  a post-start application). It also leaves the committed migration
  un-appliable as `postgres` on every fresh checkout.
- Rejected.

### `SET ROLE supabase_realtime_admin` / SECURITY DEFINER wrapper in 0007
- Pros: keeps the statement in the migration.
- Cons: `postgres` is not a member of the owning role, so `SET ROLE`
  fails; wrapping the statement in a function or a `DO` block changes
  nothing — the ownership check still runs, and a security-definer
  function owned by `postgres` is still not the table owner.
- Rejected (same conclusion as Supabase's troubleshooting page).

### Extend the strip to the live-policies job
- Pros: the job would provision.
- Cons: defeats the job's purpose, which is to prove the migrations
  intact; the strip is what hid this bug in the first place.
- Rejected.

### New migration 0025 to enable RLS on realtime.messages
- Pros: no edit to an applied migration file.
- Cons: the same 42501 — the statement cannot run as `postgres` in a
  migration either — and RLS is already enabled, so there is no state
  change to record.
- Rejected.

### Change the table owner to postgres
- Pros: the statement would run.
- Cons: the table is owned by an internal role; ownership cannot be
  granted, and Supabase support cannot grant it either.
- Rejected.

## Consequences

- The local stack provisions with the migrations intact in both CI
  jobs; the `live-policies` job can run and its guard proves RLS is
  enabled on `realtime.messages` by reading the catalog.
- Editing an applied migration file is an exception to the usual rule,
  and it is safe here only because the removed statement could never
  execute as `postgres`: the effective production state equals the
  file without it, so there is no production change and no new
  migration. The removal is recorded in `docs/migrations-applied.md`
  and in the comment left in 0007.
- PR #138 needs a rebase onto this fix: its "Verify migrations are
  intact" step greps the workspace copy for the removed line and must
  be updated to assert the line is absent from
  `migrations/0007_chat.sql` instead, relying on
  `scripts/e2e/live-policies.sql` for the catalog assertion. The
  header comment of `scripts/e2e/live-policies.sql` about the strip
  also becomes outdated and should be updated in that rebase.
- If a future Supabase/CLI version changes who owns `realtime.messages`
  or how RLS is enabled on it, the catalog assertion in
  `live-policies.sql` is the tripwire: it fails loudly instead of
  silently passing with RLS off.
