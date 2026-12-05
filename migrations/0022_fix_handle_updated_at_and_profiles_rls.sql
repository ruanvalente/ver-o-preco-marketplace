-- Fix the remaining low-risk linter warnings from #134 (items 2 and 4).
--
-- 1. `public.handle_updated_at()` had no fixed `search_path`
--    (`proconfig` was null). It now uses `pg_catalog, public`, the same
--    convention as the other functions in the repo. The function is used
--    by the triggers `set_profiles_updated_at` on `public.profiles` and
--    `set_products_updated_at` on `public.products`; CREATE OR REPLACE
--    keeps the same signature, so both triggers keep working.
--
-- 2. The three `public.profiles` policies that check ownership
--    ("Users can read own profile", "Users can insert own profile" and
--    "Users can update own profile") re-evaluated `auth.uid()` for every
--    row. They now use `(select auth.uid())`, as recommended by the
--    Supabase linter (`auth_rls_initplan`). The policy names, roles and
--    conditions are otherwise unchanged. The fourth policy, "Anyone can
--    read public profiles", uses `USING (true)` and is not touched.
--
-- Deliberately NOT included here: moving `pg_trgm` out of the `public`
-- schema, leaked password protection (a Supabase Auth panel toggle),
-- unused indexes and multiple permissive policies. See issue #134.
--
-- Issue: #134.
-- Apply with the Supabase SQL editor, or:
--   psql "$DATABASE_URL" -f migrations/0022_fix_handle_updated_at_and_profiles_rls.sql

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile" ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);
