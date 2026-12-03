-- Execute only against the disposable local E2E database as postgres.
BEGIN;
DO $$
DECLARE
  relation text;
  role_name text;
  operation text;
  expected boolean;
  actual boolean;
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
            'profiles', 'categories', 'products', 'product_images',
            'product_search_synonyms', 'category_listing_counts')
          WHEN role_name = 'service_role' THEN operation = 'INSERT' AND relation = 'web_vital_events'
          WHEN operation = 'SELECT' THEN relation <> 'web_vital_events'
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
