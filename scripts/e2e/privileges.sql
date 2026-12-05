-- Execute only against the disposable local E2E database as postgres.
BEGIN;
DO $$
DECLARE
  relation text;
  role_name text;
  operation text;
  expected boolean;
  actual boolean;
  column_name text;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'profiles', 'categories', 'products', 'product_images', 'favorites',
    'conversations', 'messages', 'product_search_synonyms',
    'web_vital_events', 'category_listing_counts'
  ] LOOP
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      FOREACH operation IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
        expected := CASE
          WHEN role_name = 'anon' THEN operation = 'SELECT' AND relation IN (
            'categories', 'products', 'product_images',
            'product_search_synonyms', 'category_listing_counts')
          WHEN role_name = 'service_role' THEN operation = 'INSERT' AND relation = 'web_vital_events'
          WHEN operation = 'SELECT' THEN relation NOT IN ('web_vital_events', 'profiles')
          WHEN operation = 'INSERT' THEN relation IN (
            'profiles', 'products', 'product_images', 'favorites', 'conversations', 'messages')
          WHEN operation = 'UPDATE' THEN relation IN ('profiles', 'products', 'product_images')
          WHEN operation = 'DELETE' THEN relation IN ('products', 'product_images', 'favorites')
          ELSE false
        END;
        actual := has_table_privilege(role_name, 'public.' || relation, operation);
        IF actual IS DISTINCT FROM expected THEN
          RAISE EXCEPTION 'Unexpected table privilege: role %, table %, operation %', role_name, relation, operation;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  IF NOT has_column_privilege('authenticated', 'public.messages', 'read_at', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.messages', 'content', 'UPDATE') THEN
    RAISE EXCEPTION 'Unexpected message column UPDATE privileges';
  END IF;
  -- Migration 0023 (#121): SELECT on profiles is granted per column, not
  -- at table level. anon/authenticated must read exactly the six public
  -- columns and hold no table-level SELECT on profiles.
  IF has_table_privilege('anon', 'public.profiles', 'SELECT')
     OR has_table_privilege('authenticated', 'public.profiles', 'SELECT') THEN
    RAISE EXCEPTION 'Unexpected table-level SELECT on profiles after 0023';
  END IF;
  FOR column_name IN
    SELECT c.column_name
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'profiles'
  LOOP
    expected := column_name IN (
      'id', 'display_name', 'avatar_path', 'location', 'created_at', 'updated_at');
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      actual := has_column_privilege(role_name, 'public.profiles', column_name, 'SELECT');
      IF actual IS DISTINCT FROM expected THEN
        RAISE EXCEPTION 'Unexpected column SELECT privilege: role %, column %, expected %', role_name, column_name, expected;
      END IF;
    END LOOP;
  END LOOP;
  FOR relation IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND c.relname IN (
        'profiles', 'categories', 'products', 'product_images', 'favorites',
        'conversations', 'messages', 'product_search_synonyms', 'web_vital_events'
      )
      AND NOT c.relrowsecurity
  LOOP
    RAISE EXCEPTION 'RLS disabled for %', relation;
  END LOOP;
END $$;

-- No service-role credential is created, sent to a browser or persisted.
SET LOCAL ROLE service_role;
INSERT INTO public.web_vital_events (name, value, rating, navigation_type)
VALUES ('CLS', 0, 'good', 'navigate');
ROLLBACK;
