-- SECURITY: harden the public product-images bucket (#102).
--
-- The bucket remains public for catalog reads, but new writes are constrained to
-- the seller's own folder, a single path segment, and the image MIME types/sizes
-- accepted by the listings flow. Existing valid objects remain readable because
-- SELECT stays bucket-wide and no objects are moved or rewritten.
--
-- Magic-byte/server-side content validation is intentionally deferred to the
-- follow-up security issue tracked in docs/architecture/observability.md.
--
-- Rollback: create a forward migration that restores the previous bucket limits
-- and policies. Do not edit migrations 0001-0016 after they are applied.
--
-- Apply with the Supabase SQL editor, or:
--   psql "$DATABASE_URL" -f migrations/0016_product_images_bucket_limits.sql

BEGIN;

-- Keep the bucket public for catalog reads, but enforce the same 5 MB limit and
-- image MIME allowlist used by the client and server-side listing validation.
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public catalog reads remain bucket-wide. This policy is unchanged in effect,
-- but recreated idempotently so the migration can be reapplied safely.
DROP POLICY IF EXISTS "Public product images are readable" ON storage.objects;
CREATE POLICY "Public product images are readable"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'product-images');

-- Writes are restricted to the authenticated owner's top-level folder and to
-- object names that match the listing image path shape:
-- <auth.uid()>/<filename>.<jpg|jpeg|png|webp>
DROP POLICY IF EXISTS "Sellers can upload product images" ON storage.objects;
CREATE POLICY "Sellers can upload product images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  AND array_length(storage.foldername(name), 1) = 1
  AND lower(storage.extension(name)) = ANY (
    ARRAY['jpg', 'jpeg', 'png', 'webp']
  )
);

DROP POLICY IF EXISTS "Sellers can update own product images" ON storage.objects;
CREATE POLICY "Sellers can update own product images"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  AND array_length(storage.foldername(name), 1) = 1
  AND lower(storage.extension(name)) = ANY (
    ARRAY['jpg', 'jpeg', 'png', 'webp']
  )
)
WITH CHECK (
  bucket_id = 'product-images'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  AND array_length(storage.foldername(name), 1) = 1
  AND lower(storage.extension(name)) = ANY (
    ARRAY['jpg', 'jpeg', 'png', 'webp']
  )
);

-- DELETE keeps the existing owner-folder boundary. It is not tightened to the
-- new filename shape so owners can still clean up legacy objects written before
-- this migration, while new writes remain constrained.
DROP POLICY IF EXISTS "Sellers can delete own product images" ON storage.objects;
CREATE POLICY "Sellers can delete own product images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
);

COMMIT;
