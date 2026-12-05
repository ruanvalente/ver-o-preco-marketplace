import { expect, test } from "@playwright/test";

import { e2ePassword } from "./e2e-password";

test("public API grants are least privilege and RLS still filters rows", async ({ request }, testInfo) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):/.test(url)) {
    throw new Error("Privilege E2E requires local Supabase and its publishable key.");
  }

  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  for (const table of [
    "profiles", "categories", "products", "product_images",
    "product_search_synonyms", "category_listing_counts",
  ]) {
    const response = await request.get(`${url}/rest/v1/${table}?select=*&limit=1`, { headers });
    expect(response.status(), `anon SELECT ${table}`).toBe(200);
  }

  for (const table of ["favorites", "conversations", "messages", "web_vital_events"]) {
    const response = await request.get(`${url}/rest/v1/${table}?select=*&limit=1`, { headers });
    expect(response.status(), `anon SELECT ${table}`).toBe(401);
  }

  const denied = await request.post(`${url}/rest/v1/categories`, {
    headers: { ...headers, "content-type": "application/json" },
    data: { slug: "not-allowed", name: "Denied" },
  });
  expect(denied.status()).toBe(401);

  const login = await request.post(`${url}/auth/v1/token?grant_type=password`, {
    headers: { apikey: key, "content-type": "application/json" },
    data: {
      email: `e2e_${process.env.E2E_RUN_ID ?? "local"}_${process.env.E2E_WORKER_ID ?? "0"}_${testInfo.parallelIndex}.buyer@example.test`,
      password: e2ePassword(),
    },
  });
  console.info(`[ACL E2E worker=${testInfo.parallelIndex}] buyer login HTTP ${login.status()}`);
  expect(login.status()).toBe(200);
  const { access_token } = await login.json() as { access_token: string };
  const authHeaders = { apikey: key, Authorization: `Bearer ${access_token}` };

  for (const table of ["favorites", "conversations", "messages"]) {
    const response = await request.get(`${url}/rest/v1/${table}?select=*&limit=1`, { headers: authHeaders });
    expect(response.status(), `authenticated SELECT ${table}`).toBe(200);
  }
  const privateEvents = await request.get(`${url}/rest/v1/web_vital_events?select=*&limit=1`, { headers: authHeaders });
  expect(privateEvents.status()).toBe(403);
  const forbidden = await request.patch(`${url}/rest/v1/messages?id=eq.00000000-0000-4000-8000-000000000000`, {
    headers: { ...authHeaders, "content-type": "application/json" },
    data: { content: "cannot change message content" },
  });
  expect(forbidden.status()).toBe(403);
  const ownFavorites = await request.get(`${url}/rest/v1/favorites?select=*`, { headers: authHeaders });
  expect(ownFavorites.status()).toBe(200);

  const products = await request.get(`${url}/rest/v1/products?select=id,title&title=eq.E2E%20product%20e2e_${process.env.E2E_RUN_ID ?? "local"}_${process.env.E2E_WORKER_ID ?? "0"}_${testInfo.parallelIndex}`, { headers });
  expect(products.status(), "seeded product lookup").toBe(200);
  const [product] = await products.json() as { id: string }[];
  expect(product).toBeDefined();
  const profile = await request.get(`${url}/auth/v1/user`, { headers: authHeaders });
  expect(profile.status()).toBe(200);
  const { id: userId } = await profile.json() as { id: string };
  const favorite = { user_id: userId, product_id: product.id };
  const writeHeaders = { ...authHeaders, "content-type": "application/json" };
  const sellerLogin = await request.post(`${url}/auth/v1/token?grant_type=password`, {
    headers: { apikey: key, "content-type": "application/json" },
    data: {
      email: `e2e_${process.env.E2E_RUN_ID ?? "local"}_${process.env.E2E_WORKER_ID ?? "0"}_${testInfo.parallelIndex}.seller@example.test`,
      password: e2ePassword(),
    },
  });
  expect(sellerLogin.status(), "second user login").toBe(200);
  const sellerToken = (await sellerLogin.json() as { access_token: string }).access_token;
  const sellerHeaders = { apikey: key, Authorization: `Bearer ${sellerToken}` };
  const crossUserInsert = await request.post(`${url}/rest/v1/favorites`, {
    headers: { ...sellerHeaders, "content-type": "application/json" },
    data: favorite,
  });
  expect(crossUserInsert.status(), "cross-user INSERT denied by RLS").toBe(403);
  const insert = await request.post(`${url}/rest/v1/favorites`, { headers: writeHeaders, data: favorite });
  console.info(`[ACL E2E worker=${testInfo.parallelIndex}] own INSERT HTTP ${insert.status()}`);
  expect(insert.status(), "own favorite INSERT").toBe(201);
  try {
    const repeat = await request.post(`${url}/rest/v1/favorites?on_conflict=user_id,product_id`, {
      headers: { ...writeHeaders, Prefer: "resolution=ignore-duplicates" },
      data: favorite,
    });
    expect(repeat.status(), "favorite conflict ignore-duplicates").toBe(201);
    const visible = await request.get(`${url}/rest/v1/favorites?user_id=eq.${userId}&product_id=eq.${product.id}&select=id`, { headers: authHeaders });
    expect(visible.status()).toBe(200);
    expect((await visible.json() as unknown[])).toHaveLength(1);
    const hidden = await request.get(`${url}/rest/v1/favorites?user_id=eq.${userId}&product_id=eq.${product.id}&select=id`, { headers: sellerHeaders });
    expect(hidden.status(), "cross-user SELECT").toBe(200);
    expect((await hidden.json() as unknown[])).toHaveLength(0);
    const crossUserDelete = await request.delete(`${url}/rest/v1/favorites?user_id=eq.${userId}&product_id=eq.${product.id}`, {
      headers: { ...sellerHeaders, Prefer: "return=representation" },
    });
    expect(crossUserDelete.status(), "cross-user DELETE").toBe(200);
    expect((await crossUserDelete.json() as unknown[])).toHaveLength(0);
  } finally {
    const remove = await request.delete(`${url}/rest/v1/favorites?user_id=eq.${userId}&product_id=eq.${product.id}`, { headers: authHeaders });
    expect(remove.status(), "own favorite DELETE").toBe(204);
  }
});
