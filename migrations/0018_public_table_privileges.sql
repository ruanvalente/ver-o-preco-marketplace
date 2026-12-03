-- Explicit Data API table privileges. RLS still controls which rows are visible
-- and writable. Reset inherited hosted defaults before granting the minimum.
REVOKE ALL ON TABLE
  public.profiles, public.categories, public.products, public.product_images,
  public.favorites, public.conversations, public.messages,
  public.product_search_synonyms, public.web_vital_events,
  public.category_listing_counts
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
  public.profiles, public.categories, public.products, public.product_images,
  public.product_search_synonyms, public.category_listing_counts
TO anon;

GRANT SELECT ON TABLE
  public.profiles, public.categories, public.products, public.product_images,
  public.favorites, public.conversations, public.messages,
  public.product_search_synonyms, public.category_listing_counts
TO authenticated;

GRANT INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.products, public.product_images
TO authenticated;
GRANT INSERT, DELETE ON TABLE public.favorites TO authenticated;
GRANT INSERT ON TABLE public.conversations, public.messages TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.messages TO authenticated;

-- This server-only telemetry endpoint uses the service-role key.
GRANT INSERT ON TABLE public.web_vital_events TO service_role;

-- All application primary keys are UUIDs; migrations create no sequences.
-- Future sequences must be granted explicitly in their creating migration.
