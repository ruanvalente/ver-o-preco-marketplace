-- Restrict public reads of the product-images bucket to images of active
-- listings (#116).
--
-- The previous policy allowed any anon or authenticated user to read any
-- object in the bucket when the path was known, including images of draft,
-- paused and sold listings. The RLS policies of the `product_images` table
-- protect the metadata, but not the file itself.
--
-- Two SELECT policies replace the old bucket-wide one, following the same
-- EXISTS patterns already used by the `product_images` table policies in
-- migrations/0003_products.sql ("Images of active products are publicly
-- readable" and "Sellers can read own product images"):
--
-- * "Public product images are readable": anon and authenticated can read
--   an object only when a `product_images` row points at it
--   (`storage_path` holds the object path inside the bucket, i.e.
--   `storage.objects.name`) and the product is `active`.
-- * "Owners can read own product images": an authenticated seller can read
--   the images of their own listings in any status, so drafts can be
--   previewed and edited by their owner.
--
-- The upload, update and delete policies from
-- 0016_product_images_bucket_limits.sql are unchanged.
--
-- Issue: #116.
-- Apply with the Supabase SQL editor, or:
--   psql "$DATABASE_URL" -f migrations/0020_product_images_active_policy.sql

DROP POLICY IF EXISTS "Public product images are readable" ON storage.objects;

CREATE POLICY "Public product images are readable"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (
  bucket_id = 'product-images'
  AND EXISTS (
    SELECT 1
    FROM public.product_images pi
    JOIN public.products p ON p.id = pi.product_id
    WHERE pi.storage_path = name
      AND p.status = 'active'
  )
);

CREATE POLICY "Owners can read own product images"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'product-images'
  AND EXISTS (
    SELECT 1
    FROM public.product_images pi
    JOIN public.products p ON p.id = pi.product_id
    WHERE pi.storage_path = name
      AND p.seller_id = (SELECT auth.uid())
  )
);
