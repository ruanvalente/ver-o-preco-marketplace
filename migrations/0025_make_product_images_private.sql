-- Enforce listing visibility for object downloads (#147).
BEGIN;

UPDATE storage.buckets
SET public = false
WHERE id = 'product-images';

CREATE INDEX IF NOT EXISTS product_images_storage_path_idx
  ON public.product_images (storage_path);

ALTER POLICY "Public product images are readable" ON storage.objects
USING (
  bucket_id = 'product-images'
  AND storage.allow_only_operation('object.get_authenticated')
  AND EXISTS (
    SELECT 1
    FROM public.product_images pi
    JOIN public.products p ON p.id = pi.product_id
    WHERE pi.storage_path = storage.objects.name
      AND p.status = 'active'
      AND (storage.foldername(storage.objects.name))[1] = p.seller_id::text
  )
);

-- Keep previews and deletion working before linking and after unlinking.
-- Signed URL issuance would let later requests skip the listing status check.
ALTER POLICY "Owners can read own product images" ON storage.objects
USING (
  bucket_id = 'product-images'
  AND storage.allow_any_operation(ARRAY[
    'object.get_authenticated',
    'object.get_authenticated_info',
    'object.delete',
    'object.delete_many'
  ])
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

COMMIT;
