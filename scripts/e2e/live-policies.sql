-- Live-policy assertions for issue #117. Execute only against the
-- disposable local E2E database as postgres, after `supabase db reset`
-- with the migrations copied verbatim.
--
-- Unlike scripts/e2e/privileges.sql, which checks table grants and RLS,
-- this file checks the policies that only a live database can prove:
-- Storage bucket policies and realtime RLS. If a policy is removed or
-- its definition is weakened, this script raises and the CI job fails.
BEGIN;
DO $$
DECLARE
  policy_name text;
  expected text[];
  actual text[];
BEGIN
  -- Realtime RLS must be enabled on realtime.messages. The redundant
  -- ALTER TABLE that used to enable it was removed from migration
  -- 0007_chat.sql (issue #144, ADR-0012) because the realtime extension
  -- already enables RLS on this table; this check proves it by reading
  -- the catalog instead of setting it.
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'realtime' AND c.relname = 'messages'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS disabled for realtime.messages';
  END IF;

  -- Realtime channel policies: participants can join and broadcast.
  -- NOTE: keep this array in alphabetical order. The actual array is
  -- built with ORDER BY policyname, and PostgreSQL array comparison is
  -- order-sensitive, so any other order false-positives here.
  expected := ARRAY[
    'Participants can broadcast within their conversation channels',
    'Participants can join their conversation channels'
  ];
  SELECT array_agg(p.policyname ORDER BY p.policyname)
    INTO actual
    FROM pg_policies p
    WHERE p.schemaname = 'realtime' AND p.tablename = 'messages';
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Unexpected realtime.messages policies: %', actual;
  END IF;

  -- The realtime publication must include public.messages, or
  -- postgres_changes events never reach subscribers.
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    RAISE EXCEPTION 'public.messages missing from supabase_realtime publication';
  END IF;

  -- Storage bucket policies. Removing or renaming any of these must fail
  -- the job, because no unit test exercises the live Storage API.
  -- NOTE: 'Sellers can upload product images' (INSERT) and 'Sellers can
  -- update own product images' (UPDATE) are deliberately NOT in this
  -- list: migration 0024 (#129) dropped them to close the direct Storage
  -- upload bypass for product-images. Uploads go through
  -- POST /api/uploads/listings with the service-role client. The negative
  -- check below proves the bypass stays closed.
  FOREACH policy_name IN ARRAY ARRAY[
    'Public product images are readable',
    'Owners can read own product images',
    'Sellers can delete own product images',
    'Conversation participants can read chat images',
    'Participants can upload their own chat images',
    'Users can remove their own chat image uploads',
    'Public avatar images are readable',
    'Users can upload own avatars',
    'Users can update own avatars',
    'Users can delete own avatars'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
        AND p.policyname = policy_name
    ) THEN
      RAISE EXCEPTION 'Missing storage.objects policy: %', policy_name;
    END IF;
  END LOOP;

  -- Direct product-images writes must stay closed (migration 0024, #129).
  FOREACH policy_name IN ARRAY ARRAY[
    'Sellers can upload product images',
    'Sellers can update own product images'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
        AND p.policyname = policy_name
    ) THEN
      RAISE EXCEPTION 'Direct product-images write policy is back: %', policy_name;
    END IF;
  END LOOP;

  -- The public product-images policy must stay tied to active listings
  -- (migration 0020, issue #116). A bucket-wide policy would pass the
  -- existence check above but must fail here.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
      AND p.policyname = 'Public product images are readable'
      AND p.qual ILIKE '%status = ''active''%'
      AND p.qual ILIKE '%foldername%p.seller_id%'
      AND p.qual ILIKE '%allow_only_operation%object.get_authenticated%'
  ) THEN
    RAISE EXCEPTION 'Public product-images policy is not restricted to active listings';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
      AND p.policyname = 'Owners can read own product images'
      AND p.qual ILIKE '%allow_any_operation%object.get_authenticated%'
      AND p.qual ILIKE '%object.get_authenticated_info%'
      AND p.qual ILIKE '%object.delete_many%'
  ) THEN
    RAISE EXCEPTION 'Owner product-images policy does not restrict Storage operations';
  END IF;

  -- Product and chat images rely on Storage RLS for downloads.
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'product-images' AND NOT public
  ) THEN
    RAISE EXCEPTION 'product-images bucket is not private';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'avatars' AND public
  ) THEN
    RAISE EXCEPTION 'avatars bucket is not public';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'chat-images' AND NOT public
  ) THEN
    RAISE EXCEPTION 'chat-images bucket is not private';
  END IF;
END $$;
ROLLBACK;
