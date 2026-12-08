-- Deterministic, local-only E2E seed. Never run against a remote project.
-- The namespace is supplied by the workflow; values remain safe placeholders.
-- __E2E_PASSWORD__ is substituted per run by scripts/e2e/supabase.sh with a
-- random value (issue #119); this file must never contain a literal password.
DO $$
DECLARE
  namespace text := '__E2E_NAMESPACE__';
  seller uuid := ('00000000-' || substr(md5(namespace || ':seller'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':seller'), 5, 12))::uuid;
  buyer uuid := ('00000000-' || substr(md5(namespace || ':buyer'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':buyer'), 5, 12))::uuid;
  category uuid := ('00000000-' || substr(md5(namespace || ':category'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':category'), 5, 12))::uuid;
  category_alt uuid := ('00000000-' || substr(md5(namespace || ':category_alt'), 1, 4) || '-4000-8000-' || substr(md5(namespace || ':category_alt'), 5, 12))::uuid;
BEGIN
  INSERT INTO auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    instance_id, confirmation_token, recovery_token, email_change_token_new,
    email_change, created_at, updated_at, last_sign_in_at,
    raw_app_meta_data, raw_user_meta_data
  )
  VALUES
    (
      seller, 'authenticated', 'authenticated', namespace || '.seller@example.test',
      crypt('__E2E_PASSWORD__', gen_salt('bf')), now(),
      '00000000-0000-0000-0000-000000000000', '', '', '', '',
      now(), now(), now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
      jsonb_build_object('sub', seller::text, 'email', namespace || '.seller@example.test', 'email_verified', true, 'phone_verified', false)
    ),
    (
      buyer, 'authenticated', 'authenticated', namespace || '.buyer@example.test',
      crypt('__E2E_PASSWORD__', gen_salt('bf')), now(),
      '00000000-0000-0000-0000-000000000000', '', '', '', '',
      now(), now(), now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
      jsonb_build_object('sub', buyer::text, 'email', namespace || '.buyer@example.test', 'email_verified', true, 'phone_verified', false)
    )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, display_name, location)
  VALUES (seller, 'E2E Seller ' || namespace, 'Belém'), (buyer, 'E2E Buyer ' || namespace, 'Belém')
  ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name;

  INSERT INTO public.categories (id, slug, name, sort_order)
  VALUES (category, 'e2e-' || replace(namespace, '_', '-'), 'E2E Catalog ' || namespace, 999)
  ON CONFLICT (id) DO NOTHING;

  -- Secondary category used by catalog filter E2E (kept namespaced/deterministic).
  INSERT INTO public.categories (id, slug, name, sort_order)
  VALUES (category_alt, 'e2e-alt-' || replace(namespace, '_', '-'), 'E2E Alt ' || namespace, 998)
  ON CONFLICT (id) DO NOTHING;

  -- Main product (kept stable: used by existing favorites/chat E2E).
  INSERT INTO public.products (seller_id, category_id, title, description, price, condition, city, status)
  SELECT seller, category, 'E2E product ' || namespace, 'Deterministic E2E fixture', 10.00, 'new', 'Belém', 'active'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.products WHERE title = 'E2E product ' || namespace AND seller_id = seller
  );

  -- Related product in same category (product detail related-products E2E).
  INSERT INTO public.products (seller_id, category_id, title, description, price, condition, city, status)
  SELECT seller, category, 'E2E related ' || namespace, 'Deterministic related-product fixture for Playwright E2E.', 25.00, 'good', 'Ananindeua', 'active'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.products WHERE title = 'E2E related ' || namespace AND seller_id = seller
  );

  -- Alternative product for catalog filters/pagination/sort E2E.
  INSERT INTO public.products (seller_id, category_id, title, description, price, condition, city, status)
  SELECT seller, category_alt, 'E2E alt ' || namespace, 'Deterministic alternate fixture for catalog filter E2E.', 99.00, 'like_new', 'Castanhal', 'active'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.products WHERE title = 'E2E alt ' || namespace AND seller_id = seller
  );
END $$;
