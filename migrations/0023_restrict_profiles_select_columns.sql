-- Restrict what the Data API can read from `public.profiles` to the columns
-- the app actually exposes (#121).
--
-- The problem: the "Anyone can read public profiles" policy is
-- `USING (true)` for anon and authenticated, and migration 0018 granted
-- table-level SELECT on `public.profiles` to both roles. RLS policies only
-- filter rows, never columns, so any column added to `profiles` in the
-- future (a phone number, for example) would become readable by anonymous
-- users through PostgREST automatically, with no other change.
--
-- The fix, chosen from the two options in #121, restricts the privileges
-- instead of replacing the reads with a view/RPC:
--
-- * The public profile is read through PostgREST embedded relations that
--   rely on the `profiles` foreign keys
--   (`seller:profiles!products_seller_id_fkey` in
--   `src/features/products/utils/product-mappers.ts` and
--   `buyer`/`seller:profiles!conversations_*_fkey` in
--   `src/features/chat/services/chat.service.ts`), and through the
--   SECURITY INVOKER function `search_products` (0013). A view has no
--   foreign keys, so moving those reads to a view would require
--   refactoring the product and chat services. Column privileges keep
--   every existing read working unchanged.
-- * Column-level SELECT grants are explicit per column. A column added
--   later has no grant, so it is not readable through the Data API until
--   a migration explicitly grants it. That is the protection: adding a
--   column can no longer leak it by accident.
--
-- What changes:
--
-- * Table-level SELECT on `public.profiles` is revoked from anon and
--   authenticated (undoing the 0018 grant for reads).
-- * SELECT is granted, per column, to anon and authenticated, on exactly
--   the columns the app reads today through the Data API: `id`,
--   `display_name`, `avatar_path`, `location`, `created_at` and
--   `updated_at`. These are the columns of PROFILE_SELECT in
--   `src/features/profile/services/profile.service.ts` (the public
--   profile page shows `created_at` as "Membro desde"), the product
--   and chat embeds, and `search_products`. No other column is granted.
-- * INSERT/UPDATE grants for authenticated and every RLS policy are
--   unchanged. In particular "Anyone can read public profiles" still
--   allows all rows — it governs rows, while these grants govern which
--   columns of those rows the Data API may return.
--
-- Future migrations MUST NOT `GRANT SELECT ON public.profiles` (table
-- level) to anon or authenticated: that would silently reopen every
-- column, including future ones. If a new column must become public,
-- grant it explicitly by column in the migration that adds it. The test
-- `src/features/profile/tests/profiles-public-columns.test.ts` guards
-- this invariant.
--
-- Issue: #121.
-- Apply with the Supabase SQL editor, or:
--   psql "$DATABASE_URL" -f migrations/0023_restrict_profiles_select_columns.sql

REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;

GRANT SELECT (id, display_name, avatar_path, location, created_at, updated_at)
  ON TABLE public.profiles
  TO anon, authenticated;
