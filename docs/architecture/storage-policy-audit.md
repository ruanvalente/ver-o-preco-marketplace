# Storage policy audit

Scope: documentation-only audit of the three Supabase Storage buckets used by
the application (`product-images`, `avatars`, `chat-images`). Evidence comes
from versioned migrations and current application code. Date: 2026-11-30.

**Verdict: already satisfied. No migration `0016` is part of this batch.**
Policies were introduced in `0003_products.sql`, `0006_profile_avatars.sql` and
`0007_chat.sql`; `0010_chat_signed_url_authorization.sql` is a signed-URL
authorization RPC, **not** a Storage bucket policy change. No SQL was executed,
no migration was applied and no MCP write was performed. The Supabase MCP check
done during the security review was read-only and project-scoped, with no
secrets read or printed.

## 1. Trust boundary

Object names, paths, MIME types and file contents arrive from the browser and
are untrusted. Authorization never uses a user id supplied by the client: the
policies derive identity from `auth.uid()` in the database, and chat access
additionally uses `public.is_conversation_participant`
(`migrations/0010_chat_signed_url_authorization.sql:11-32`), which reads the
session server-side and fails closed. Client-side file validation is UX, not
the security boundary.

## 2. `product-images` — public bucket

Bucket declaration: `migrations/0003_products.sql:231-233`
(`public = true`, no bucket-level size/MIME limit). Intended shape:
`<auth.uid()>/<timestamp>-<uuid>.<ext>` from
`src/features/listings/services/listing-storage.service.ts:73-81`.

| Operation | Migration evidence | Intent | Code evidence |
| --- | --- | --- | --- |
| SELECT | `migrations/0003_products.sql:235-238` — "Public product images are readable", `TO anon, authenticated`, `USING (bucket_id = 'product-images')`. | Public read: catalog images are visible without a session. | `src/features/products/services/products.service.ts:53-54`; `src/features/favorites/services/favorites.service.ts:46-47`; `src/features/chat/services/chat.service.ts:162-166,206-210` (public URLs). |
| INSERT | `migrations/0003_products.sql:240-246` — `TO authenticated`, `WITH CHECK` requires `(storage.foldername(name))[1] = auth.uid()`. | Private write: only the owner's folder. | `src/features/listings/services/listing-storage.service.ts:52-81` uploads under the authenticated user's id; file validation at `src/features/listings/schemas/listing.schemas.ts:99-129`. |
| UPDATE | `migrations/0003_products.sql:248-258` — owner folder required in both `USING` and `WITH CHECK`. | Private overwrite of an owned object. | No direct overwrite flow in application code; image sets are replaced transactionally in the database (`migrations/0004_listing_images.sql`) and stale objects removed via `src/features/listings/services/listing-storage.service.ts:111-118`. |
| DELETE | `migrations/0003_products.sql:260-266` — owner folder required in `USING`. | Private delete of an owned object. | `src/features/listings/services/listing-storage.service.ts:111-118` (browser `storage.remove`); RLS still rejects paths outside the caller's folder. |

## 3. `avatars` — public bucket, constrained paths

Bucket declaration: `migrations/0006_profile_avatars.sql:8-26`
(`public = true`, 2 MB limit, JPEG/JPG/PNG/WebP). Intended shape:
`<auth.uid()>/avatar.<jpg|jpeg|png|webp>`; SELECT additionally requires exactly
one folder and an avatar-shaped filename. The private `veropreco` bucket must
not be made public for avatars.

| Operation | Migration evidence | Intent | Code evidence |
| --- | --- | --- | --- |
| SELECT | `migrations/0006_profile_avatars.sql:28-35` — public read limited to `avatars` objects with one folder and `avatar.<ext>` filename. | Public read of profile avatars only. | `src/features/profile/services/profile.service.ts:21`; `src/features/chat/services/chat.service.ts:127,153` (public URLs). |
| INSERT | `migrations/0006_profile_avatars.sql:38-46` — `TO authenticated`, owner folder + one folder + avatar filename shape. | Private write in the owner's folder only. | `src/features/profile/services/profile-storage.service.ts:16-51` validates the file, derives the path from `auth.getUser()` and uploads; returned path re-checked at `:58-60`. |
| UPDATE | `migrations/0006_profile_avatars.sql:49-63` — owner folder and filename shape in both `USING` and `WITH CHECK`. | Private overwrite of the owner's avatar. | `src/features/profile/services/profile-storage.service.ts:44-51` uses `upsert: true` with the fixed avatar path. |
| DELETE | `migrations/0006_profile_avatars.sql:66-74` — owner folder and filename shape in `USING`. | Private cleanup of the owner's old avatars. | `src/features/profile/services/profile-storage.service.ts:69-117` lists, filters and removes only the owner's avatar-shaped objects. |

## 4. `chat-images` — private bucket, participant-scoped

Bucket declaration: `migrations/0007_chat.sql:359-372`
(`public = false`, 5 MB limit, JPEG/PNG/WebP). Intended shape:
`<conversation_id>/<auth.uid()>/<uuid>.<ext>`; access always requires an
existing conversation where the caller is buyer or seller. Reads use short-lived
signed URLs; the bucket must never become public.

| Operation | Migration evidence | Intent | Code evidence |
| --- | --- | --- | --- |
| SELECT | `migrations/0007_chat.sql:381-397` — `TO authenticated`, two folders and buyer/seller membership via `EXISTS`. | Private read for conversation participants only. | `src/features/chat/services/chat-storage.service.ts:80-103` and `src/features/chat/services/chat.service.ts:263-285` check participation before signing; `src/features/chat/services/chat-client.service.ts:75-95` signs only paths returned by the participant-scoped conversation query. |
| INSERT | `migrations/0007_chat.sql:399-418` — two folders, second folder = `auth.uid()`, UUID filename with allowed extension, and participant membership. | Private upload to the caller's own folder in a conversation they belong to. | `src/features/chat/services/chat-storage.service.ts:39-77` derives the path and uploads; file validation at `src/features/chat/schemas/chat.schemas.ts:78-95`. |
| UPDATE | None: `migrations/0007_chat.sql` defines no `FOR UPDATE` policy on `storage.objects` for this bucket. | No in-place update is allowed; replace means upload a new UUID path and delete the old one. | Application never calls `update` on this bucket (`src/features/chat/services/chat-storage.service.ts:59-67,118-120`). |
| DELETE | `migrations/0007_chat.sql:420-433` — two folders, second folder = `auth.uid()`, and participant membership. | Private removal of the caller's own upload. | `src/features/chat/services/chat-storage.service.ts:105-127` checks participation, then calls `storage.remove`. |

## 5. Signed URLs are a separate control

`migrations/0010_chat_signed_url_authorization.sql:1-9` states the problem:
Storage RLS covers direct bucket access, but issuing a signed URL bypasses it.
The same file creates and grants `is_conversation_participant`
(`:11-38`), which derives identity from `auth.uid()`. The browser and server
URL helpers in `chat-storage.service.ts` and `chat.service.ts` call it before
signing; the realtime history path signs only paths from an already
participant-scoped query. This is authorization for URL issuance, not a
replacement for the bucket policies above. `0008` only adjusts a product RLS
policy and does not change Storage policies.

## 6. Deferred hardening (not in this batch)

- `product-images` declares no bucket `file_size_limit` / `allowed_mime_types`
  (`migrations/0003_products.sql:231-233`) and its policies only constrain the
  first path segment (`migrations/0003_products.sql:240-266`). Client-side
  checks in `src/features/listings/schemas/listing.schemas.ts:99-129` are not a
  server-side boundary. If promoted, add limits and path-shape constraints via
  a **new versioned migration** (`migrations/0016_*.sql` or later), reviewed
  with `supabase-postgres-best-practices`; do not re-apply or edit `0003`.
- Listing and chat uploads should gain server-side metadata/magic-byte checks
  instead of trusting `File.type` / extension
  (`src/features/listings/services/listing-storage.service.ts:35-43,75-81`;
  `src/features/chat/services/chat-storage.service.ts:50-67`). Track as a
  future security issue, not a change in this batch.
- See `docs/architecture/observability.md` for future issue specs; do not
  create those issues here.
