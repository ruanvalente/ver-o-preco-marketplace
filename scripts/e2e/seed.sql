-- Deterministic, local-only E2E seed. Never run against a remote project.
-- The namespace is supplied by the workflow; values remain safe placeholders.
DO $$
DECLARE
  namespace text := '__E2E_NAMESPACE__';
  seller uuid := ('00000000-' || substr(md5(namespace || ':seller'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':seller'), 5, 12))::uuid;
  buyer uuid := ('00000000-' || substr(md5(namespace || ':buyer'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':buyer'), 5, 12))::uuid;
  category uuid := ('00000000-' || substr(md5(namespace || ':category'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':category'), 5, 12))::uuid;
BEGIN
  INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at)
  VALUES
    (seller, 'authenticated', 'authenticated', namespace || '.seller@example.test', crypt('e2e-only-password', gen_salt('bf')), now()),
    (buyer, 'authenticated', 'authenticated', namespace || '.buyer@example.test', crypt('e2e-only-password', gen_salt('bf')), now())
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.profiles (id, display_name, location)
  VALUES (seller, 'E2E Seller ' || namespace, 'Belém'), (buyer, 'E2E Buyer ' || namespace, 'Belém')
  ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name;
  INSERT INTO public.categories (id, slug, name, sort_order)
  VALUES (category, 'e2e-' || replace(namespace, '_', '-'), 'E2E Catalog ' || namespace, 999)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.products (seller_id, category_id, title, description, price, condition, city, status)
  VALUES (seller, category, 'E2E product ' || namespace, 'Deterministic E2E fixture', 10.00, 'new', 'Belém', 'active')
  ON CONFLICT DO NOTHING;
END $$;
