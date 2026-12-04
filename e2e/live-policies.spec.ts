import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

// Live Storage and realtime RLS tests for issue #117.
//
// These tests run against the ephemeral local Supabase stack provisioned
// by scripts/e2e/supabase.sh with the migrations copied verbatim (issue
// #144, ADR-0012: there is no realtime RLS strip anymore). They are
// excluded from the default Playwright config (testIgnore) and run only
// from playwright.live.config.ts, in the `live-policies` CI job.
//
// What is covered here, and not by e2e/privileges.spec.ts (PR #113):
// - Storage bucket policies: product-images (public read only for active
//   listings, owner read for own drafts), chat-images (participants only)
//   and avatars (public read, owner write).
// - Realtime with RLS intact: a participant subscribes to its private
//   conversation channel and receives a new message; an anonymous client
//   cannot join the same private channel.
// The SQL guard in scripts/e2e/live-policies.sql asserts the same policies
// exist with their expected definitions, so removing a policy fails the
// job even if an API behaviour changes first.
//
// Product-images fixtures are uploaded with the ephemeral stack's
// service-role key, not with the seller's JWT: migration 0024 (#129)
// removed the authenticated INSERT/UPDATE policies for product-images,
// so a direct Storage write is denied and POST /api/uploads/listings is
// the only write path in production. This job has no Next.js server (see
// playwright.live.config.ts), so the route is not available here. The key
// is read at runtime from `supabase status` and never exported in CI
// (scripts/e2e/supabase.test.sh forbids SERVICE_ROLE_KEY in
// .github/workflows/ci.yml); no policy is recreated or weakened.

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):/.test(url)) {
    throw new Error("Live-policy E2E requires local Supabase and its publishable key.");
  }
  return { url, key };
}

function namespace(parallelIndex: number) {
  return [
    "e2e",
    process.env.E2E_RUN_ID ?? "local",
    process.env.E2E_WORKER_ID ?? "0",
    parallelIndex,
  ].join("_");
}

// Reads the ephemeral stack's service-role key: from the environment when
// a developer exported it, otherwise from `supabase status` against the
// workspace provisioned by scripts/e2e/supabase.sh.
//
// The CLI's `status -o env` output changed with the publishable/secret
// key format (CLI 2.45+): recent versions emit the new names
// PUBLISHABLE_KEY / SECRET_KEY (values `sb_publishable_...` /
// `sb_secret_...`) and may stop emitting the legacy SERVICE_ROLE_KEY
// line the old regex required — run #133 failed exactly there
// ("supabase status did not report a SERVICE_ROLE_KEY."). A secret key
// substitutes the service-role key anywhere it was used (Supabase docs:
// "you can substitute the sb_publishable_… and sb_secret_… values
// anywhere you used the anon and service_role keys respectively"), so
// accept both names, preferring the legacy one. The line format also
// varies by CLI version (with or without the `export` prefix, quoted or
// not), so parse every `NAME=value` line instead of matching one exact
// spelling.
function serviceRoleKey(): string {
  const fromEnv =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (fromEnv) return fromEnv;
  const workspace =
    process.env.E2E_WORKSPACE ??
    // Playwright runs from the repo root (`bun run test:e2e:live`).
    path.join(process.cwd(), ".e2e", "supabase");
  let status: string;
  try {
    status = execFileSync(
      "supabase",
      ["status", "-o", "env", "--workdir", workspace],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch {
    throw new Error(
      "Live-policy E2E requires the ephemeral Supabase stack (scripts/e2e/supabase.sh setup) to read its service-role key.",
    );
  }
  const values = new Map<string, string>();
  for (const line of status.split("\n")) {
    const match = line.match(/^(?:export\s+)?([A-Z_]+)\s*=\s*"?([^"\s]+)"?\s*$/);
    if (match) values.set(match[1], match[2]);
  }
  const key = values.get("SERVICE_ROLE_KEY") ?? values.get("SECRET_KEY");
  if (!key) {
    throw new Error(
      "supabase status did not report a SERVICE_ROLE_KEY or SECRET_KEY.",
    );
  }
  return key;
}

type Session = { token: string; userId: string };

async function login(
  request: APIRequestContext,
  role: "buyer" | "seller",
  parallelIndex: number,
): Promise<Session> {
  const { url, key } = env();
  const email = `${namespace(parallelIndex)}.${role}@example.test`;
  const response = await request.post(`${url}/auth/v1/token?grant_type=password`, {
    headers: { apikey: key, "content-type": "application/json" },
    data: { email, password: "e2e-only-password" },
  });
  expect(response.status(), `${role} login`).toBe(200);
  const { access_token } = (await response.json()) as { access_token: string };
  const profile = await request.get(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${access_token}` },
  });
  expect(profile.status(), `${role} profile`).toBe(200);
  const { id } = (await profile.json()) as { id: string };
  return { token: access_token, userId: id };
}

test.describe.serial("live Storage and realtime policies", () => {
  let activeProductId = "";
  let draftProductId = "";
  let conversationId = "";
  let activeImagePath = "";
  let draftImagePath = "";
  let chatImagePath = "";
  let seller: Session;
  let buyer: Session;
  let categoryId = "";

  test.beforeAll(async ({ request }, testInfo) => {
    const { url, key } = env();
    seller = await login(request, "seller", testInfo.parallelIndex);
    buyer = await login(request, "buyer", testInfo.parallelIndex);
    const sellerHeaders = {
      apikey: key,
      Authorization: `Bearer ${seller.token}`,
      "content-type": "application/json",
    };
    const slug = `e2e-${namespace(testInfo.parallelIndex).replaceAll("_", "-")}`;
    const category = await request.get(
      `${url}/rest/v1/categories?slug=eq.${slug}&select=id`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } },
    );
    expect(category.status(), "seeded category lookup").toBe(200);
    const [categoryRow] = (await category.json()) as { id: string }[];
    expect(categoryRow, "seeded category").toBeDefined();
    categoryId = categoryRow.id;

    const createProduct = async (status: "active" | "draft") => {
      const response = await request.post(`${url}/rest/v1/products`, {
        headers: { ...sellerHeaders, Prefer: "return=representation" },
        data: {
          seller_id: seller.userId,
          category_id: categoryId,
          title: `Live policy product ${status} ${namespace(testInfo.parallelIndex)}`,
          description: "Deterministic live-policy fixture",
          price: 10,
          condition: "new",
          city: "Belém",
          status,
        },
      });
      expect(response.status(), `create ${status} product`).toBe(201);
      const [row] = (await response.json()) as { id: string }[];
      return row.id;
    };
    activeProductId = await createProduct("active");
    draftProductId = await createProduct("draft");

    // Fixture uploads for product-images go through the service-role
    // client (see the header comment): direct writes with the seller's
    // JWT are denied since migration 0024 (#129).
    const serviceRole = createClient(url, serviceRoleKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const upload = async (path: string) => {
      const { error } = await serviceRole.storage
        .from("product-images")
        .upload(path, PNG_1X1, { contentType: "image/png", upsert: false });
      expect(error, `upload ${path}`).toBeNull();
    };
    activeImagePath = `${seller.userId}/live-active-${testInfo.parallelIndex}.png`;
    draftImagePath = `${seller.userId}/live-draft-${testInfo.parallelIndex}.png`;
    await upload(activeImagePath);
    await upload(draftImagePath);
    for (const [productId, path] of [
      [activeProductId, activeImagePath],
      [draftProductId, draftImagePath],
    ] as const) {
      const row = await request.post(`${url}/rest/v1/product_images`, {
        headers: { ...sellerHeaders, Prefer: "return=representation" },
        data: { product_id: productId, storage_path: path },
      });
      expect(row.status(), `link image ${path}`).toBe(201);
    }

    const conversation = await request.post(
      `${url}/rest/v1/rpc/get_or_create_conversation`,
      {
        headers: sellerHeaders,
        data: { p_product_id: activeProductId },
      },
    );
    // get_or_create_conversation rejects the seller; the buyer opens it.
    expect(conversation.status(), "seller cannot open own conversation").not.toBe(200);
    const opened = await request.post(
      `${url}/rest/v1/rpc/get_or_create_conversation`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${buyer.token}`,
          "content-type": "application/json",
        },
        data: { p_product_id: activeProductId },
      },
    );
    expect(opened.status(), "buyer opens conversation").toBe(200);
    conversationId = (await opened.json()) as string;
    expect(conversationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );

    chatImagePath = `${conversationId}/${seller.userId}/${randomUUID()}.png`;
    const chatUpload = await request.post(
      `${url}/storage/v1/object/chat-images/${chatImagePath}`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${seller.token}`,
          "content-type": "image/png",
        },
        data: PNG_1X1,
      },
    );
    expect(chatUpload.status(), "participant uploads chat image").toBe(200);
  });

  test.afterAll(async ({ request }) => {
    const { url, key } = env();
    const headers = {
      apikey: key,
      Authorization: `Bearer ${seller.token}`,
    };
    for (const path of [activeImagePath, draftImagePath]) {
      await request.delete(`${url}/storage/v1/object/product-images/${path}`, {
        headers,
      });
    }
    await request.delete(`${url}/storage/v1/object/chat-images/${chatImagePath}`, {
      headers,
    });
    for (const productId of [activeProductId, draftProductId]) {
      await request.delete(`${url}/rest/v1/products?id=eq.${productId}`, { headers });
    }
  });

  test("product-images: public reads only active listings, owner reads own drafts", async ({
    request,
  }) => {
    const { url, key } = env();
    const anonHeaders = { apikey: key };
    const publicActive = await request.get(
      `${url}/storage/v1/object/public/product-images/${activeImagePath}`,
      { headers: anonHeaders },
    );
    expect(publicActive.status(), "anon reads active listing image").toBe(200);

    const publicDraft = await request.get(
      `${url}/storage/v1/object/public/product-images/${draftImagePath}`,
      { headers: anonHeaders },
    );
    expect(publicDraft.status(), "anon cannot read draft listing image").not.toBe(200);

    const buyerDraft = await request.get(
      `${url}/storage/v1/object/product-images/${draftImagePath}`,
      { headers: { apikey: key, Authorization: `Bearer ${buyer.token}` } },
    );
    expect(buyerDraft.status(), "non-owner cannot read draft listing image").not.toBe(
      200,
    );

    const ownerDraft = await request.get(
      `${url}/storage/v1/object/product-images/${draftImagePath}`,
      { headers: { apikey: key, Authorization: `Bearer ${seller.token}` } },
    );
    expect(ownerDraft.status(), "owner reads own draft listing image").toBe(200);
  });

  test("product-images: uploads are restricted to the owner's own folder", async ({
    request,
  }, testInfo) => {
    const { url, key } = env();
    const anonUpload = await request.post(
      `${url}/storage/v1/object/product-images/${seller.userId}/live-anon-${testInfo.parallelIndex}.png`,
      {
        headers: { apikey: key, "content-type": "image/png" },
        data: PNG_1X1,
      },
    );
    expect(anonUpload.status(), "anon cannot upload").not.toBe(200);

    const crossUpload = await request.post(
      `${url}/storage/v1/object/product-images/${seller.userId}/live-cross-${testInfo.parallelIndex}.png`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${buyer.token}`,
          "content-type": "image/png",
        },
        data: PNG_1X1,
      },
    );
    expect(crossUpload.status(), "buyer cannot upload into seller folder").not.toBe(
      200,
    );
  });

  test("chat-images: only participants can read, anon cannot", async ({ request }) => {
    const { url, key } = env();
    const participant = await request.get(
      `${url}/storage/v1/object/chat-images/${chatImagePath}`,
      { headers: { apikey: key, Authorization: `Bearer ${buyer.token}` } },
    );
    expect(participant.status(), "participant reads chat image").toBe(200);

    const anon = await request.get(
      `${url}/storage/v1/object/chat-images/${chatImagePath}`,
      { headers: { apikey: key } },
    );
    expect(anon.status(), "anon cannot read chat image").not.toBe(200);
  });

  test("avatars: public read, owner-only upload", async ({ request }) => {
    const { url, key } = env();
    const path = `${seller.userId}/avatar.png`;
    const upload = await request.post(`${url}/storage/v1/object/avatars/${path}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${seller.token}`,
        "content-type": "image/png",
      },
      data: PNG_1X1,
    });
    expect(upload.status(), "owner uploads avatar").toBe(200);
    try {
      const read = await request.get(
        `${url}/storage/v1/object/public/avatars/${path}`,
        { headers: { apikey: key } },
      );
      expect(read.status(), "anon reads avatar").toBe(200);
      const crossUpload = await request.post(
        `${url}/storage/v1/object/avatars/${path}`,
        {
          headers: {
            apikey: key,
            Authorization: `Bearer ${buyer.token}`,
            "content-type": "image/png",
          },
          data: PNG_1X1,
        },
      );
      expect(crossUpload.status(), "buyer cannot overwrite seller avatar").not.toBe(
        200,
      );
    } finally {
      await request.delete(`${url}/storage/v1/object/avatars/${path}`, {
        headers: { apikey: key, Authorization: `Bearer ${seller.token}` },
      });
    }
    // Any subscribe outcome resolves immediately; a successful join by an
    // anonymous client must fail the test, so SUBSCRIBED is resolved too.
  });

  test("realtime: participant receives a message, anon cannot join the channel", async () => {
    const { url, key } = env();
    const sellerClient = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${seller.token}` } },
    });
    const received = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("realtime message not received within 15s")),
        15_000,
      );
      const channel = sellerClient
        .channel(`conversation:${conversationId}`, {
          config: { private: true, presence: { key: seller.userId } },
        })
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          () => {
            clearTimeout(timeout);
            void sellerClient.removeChannel(channel);
            resolve();
          },
        );
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void sendMessage();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timeout);
          reject(new Error(`participant channel failed: ${status}`));
        }
      });
      async function sendMessage() {
        const response = await fetch(`${url}/rest/v1/messages`, {
          method: "POST",
          headers: {
            apikey: key,
            Authorization: `Bearer ${buyer.token}`,
            "content-type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            conversation_id: conversationId,
            sender_id: buyer.userId,
            message_type: "text",
            content: "live realtime check",
          }),
        });
        if (!response.ok) {
          clearTimeout(timeout);
          reject(new Error(`sending realtime message failed: ${response.status}`));
        }
      }
    });
    await received;

    // An anonymous client must not join a private conversation channel:
    // realtime.messages RLS has no policy for anon, so the join is refused.
    const anonClient = createClient(url, key);
    const anonStatus = await new Promise<string>((resolve) => {
      const channel = anonClient.channel(`conversation:${conversationId}`, {
        config: { private: true },
      });
      const timeout = setTimeout(() => {
        void anonClient.removeChannel(channel);
        resolve("TIMED_OUT");
      }, 10_000);
      channel.subscribe((status) => {
        clearTimeout(timeout);
        void anonClient.removeChannel(channel);
        resolve(status);
      });
    });
    expect(anonStatus, "anon cannot join private channel").not.toBe("SUBSCRIBED");
  });
});
