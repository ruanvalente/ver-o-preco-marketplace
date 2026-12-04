# Storage policy audit

Scope: audit of the three Supabase Storage buckets used by the application
(`product-images`, `avatars`, `chat-images`). Evidence comes from versioned
migrations and current application code. Initial audit date: 2026-11-30;
reconciled for issue #102 on 2026-12-01 and for issue #101 on 2026-12-02.

Issue #147 adds migration 0025 and changes the product-images read boundary.
See the [2026-12-04 follow-up](#follow-up-for-issue-147) for the current
read policy.

**Verdict: `product-images` hardening implementado por migration versionada.**
Policies were introduced in `0003_products.sql`, `0006_profile_avatars.sql` and
`0007_chat.sql`; `0010_chat_signed_url_authorization.sql` is a signed-URL
authorization RPC, **not** a Storage bucket policy change.
`0016_product_images_bucket_limits.sql` adiciona limites de bucket e restringe
shape de path para novos writes em `product-images`, mantendo leitura pública e
compatibilidade de leitura para objetos válidos existentes. Nenhum SQL foi
executado neste ambiente, nenhuma migration foi aplicada e nenhum MCP write foi
usado; a validação é estática/documental.

## 1. Trust boundary

Object names, paths, MIME types and file contents arrive from the browser and
are untrusted. Authorization never uses a user id supplied by the client: the
policies derive identity from `auth.uid()` in the database, and chat access
additionally uses `public.is_conversation_participant`
(`migrations/0010_chat_signed_url_authorization.sql:11-32`), which reads the
session server-side and fails closed. Client-side file validation is UX, not
the security boundary. Since #101, new uploads also pass a server-side pipeline
(`src/lib/uploads/validate-image.ts`) that checks declared MIME, effective
bytes, real signature and dimensions before the Storage write; the route
handlers in `src/app/api/uploads/` derive the path from `auth.uid()`.

## 2. `product-images` — original public bucket

Bucket declaration: `migrations/0003_products.sql:231-233` (initial, public, sem
limites de bucket) e `migrations/0016_product_images_bucket_limits.sql`
(hardening: `public = true`, `file_size_limit = 5242880`, `allowed_mime_types =
['image/jpeg','image/jpg','image/png','image/webp']`). Intended shape:
`<auth.uid()>/<timestamp>-<uuid>.<ext>` from
`src/features/listings/services/listing-storage.service.ts:73-81`.

| Operation | Migration evidence | Intent | Code evidence |
| --- | --- | --- | --- |
| SELECT | `migrations/0003_products.sql:235-238`, recriada idempotentemente em `migrations/0016_product_images_bucket_limits.sql` — "Public product images are readable", `TO anon, authenticated`, `USING (bucket_id = 'product-images')`. | Public read: catalog images remain visible without a session, including valid existing objects. | `src/features/products/services/products.service.ts:53-54`; `src/features/favorites/services/favorites.service.ts:46-47`; `src/features/chat/services/chat.service.ts:162-166,206-210` (public URLs). |
| INSERT | `migrations/0024_restrict_product_images_writes_to_server.sql` — no INSERT policy grants `anon`/`authenticated`; the service-role client used by `POST /api/uploads/listings` bypasses RLS and is the only writer. | Server-only write: a direct Storage write with the user-scoped client is denied, so every written byte passed the server-side magic-byte validation first. | `src/app/api/uploads/listings/route.ts:16-65` + `src/features/listings/services/listing-upload.service.ts:55-115` validate (`src/lib/uploads/validate-image.ts:54`) and upload under the server-derived uid with the service-role client. |
| UPDATE | `migrations/0024_restrict_product_images_writes_to_server.sql` — no UPDATE policy grants `anon`/`authenticated`. | No in-place update by users; replace means upload a new UUID path and delete the old one. | No direct overwrite flow in application code; image sets are replaced transactionally in the database (`migrations/0004_listing_images.sql`) and stale objects removed via `src/features/listings/services/listing-storage.service.ts:43-63`. |
| DELETE | `migrations/0016_product_images_bucket_limits.sql` — owner folder required in `USING`; shape not tightened. | Private delete of an owned object, including legacy cleanup before the shape hardening. | `src/features/listings/services/listing-storage.service.ts:43-63` (browser `storage.remove`); RLS still rejects paths outside the caller's folder. |

## 3. `avatars` — public bucket, constrained paths

Bucket declaration: `migrations/0006_profile_avatars.sql:8-26`
(`public = true`, 2 MB limit, JPEG/JPG/PNG/WebP). Intended shape:
`<auth.uid()>/avatar.<jpg|jpeg|png|webp>`; SELECT additionally requires exactly
one folder and an avatar-shaped filename. The private `veropreco` bucket must
not be made public for avatars.

| Operation | Migration evidence | Intent | Code evidence |
| --- | --- | --- | --- |
| SELECT | `migrations/0006_profile_avatars.sql:28-35` — public read limited to `avatars` objects with one folder and `avatar.<ext>` filename. | Public read of profile avatars only. | `src/features/profile/services/profile.service.ts:21`; `src/features/chat/services/chat.service.ts:127,153` (public URLs). |
| INSERT | `migrations/0006_profile_avatars.sql:38-46` — `TO authenticated`, owner folder + one folder + avatar filename shape. | Private write in the owner's folder only. | `src/app/api/uploads/avatar/route.ts:16-65` + `src/features/profile/services/profile-upload.service.ts:48-95` validate and upload with the server-derived uid; `src/features/profile/services/profile-storage.service.ts:13-46` only re-checks the returned path before persisting. |
| UPDATE | `migrations/0006_profile_avatars.sql:49-63` — owner folder and filename shape in both `USING` and `WITH CHECK`. | Private overwrite of the owner's avatar. | `src/features/profile/services/profile-upload.service.ts:74-79` uses `upsert: true` with the fixed avatar path. |
| DELETE | `migrations/0006_profile_avatars.sql:66-74` — owner folder and filename shape in `USING`. | Private cleanup of the owner's old avatars. | `src/features/profile/services/profile-storage.service.ts:48-101` lists, filters and removes only the owner's avatar-shaped objects. |

## 4. `chat-images` — private bucket, participant-scoped

Bucket declaration: `migrations/0007_chat.sql:359-372`
(`public = false`, 5 MB limit, JPEG/PNG/WebP). Intended shape:
`<conversation_id>/<auth.uid()>/<uuid>.<ext>`; access always requires an
existing conversation where the caller is buyer or seller. Reads use short-lived
signed URLs; the bucket must never become public.

| Operation | Migration evidence | Intent | Code evidence |
| --- | --- | --- | --- |
| SELECT | `migrations/0007_chat.sql:391-407` — `TO authenticated`, two folders and buyer/seller membership via `EXISTS`. | Private read for conversation participants only. | `src/features/chat/services/chat-storage.service.ts:54-77` and `src/features/chat/services/chat.service.ts:263-285` check participation before signing; `src/features/chat/services/chat-client.service.ts:75-95` signs only paths returned by the participant-scoped conversation query. |
| INSERT | `migrations/0007_chat.sql:409-428` — two folders, second folder = `auth.uid()`, UUID filename with allowed extension, and participant membership. | Private upload to the caller's own folder in a conversation they belong to. | `src/app/api/uploads/chat/route.ts:16-65` + `src/features/chat/services/chat-upload.service.ts:55-128` validate participation (`is_conversation_participant`) before validating the image and uploading under the server-derived uid. |
| UPDATE | None: `migrations/0007_chat.sql` defines no `FOR UPDATE` policy on `storage.objects` for this bucket. | No in-place update is allowed; replace means upload a new UUID path and delete the old one. | Application never calls `update` on this bucket (`src/features/chat/services/chat-upload.service.ts:107-112`; `src/features/chat/services/chat-storage.service.ts:79-101`). |
| DELETE | `migrations/0007_chat.sql:430-443` — two folders, second folder = `auth.uid()`, and participant membership. | Private removal of the caller's own upload. | `src/features/chat/services/chat-storage.service.ts:79-101` checks participation, then calls `storage.remove`. |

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

## 6. Deferred hardening / follow-up

- **Implementado (#102, migration `0016_product_images_bucket_limits.sql`):**
  `product-images` agora declara `file_size_limit` e `allowed_mime_types` no
  bucket e restringe shape de path em INSERT/UPDATE para uma pasta do owner e
  extensão de imagem permitida. SELECT permanece público bucket-wide; DELETE
  permanece restrito ao owner-folder para permitir cleanup de objetos legados.
  Rollback deve ser feito por migration forward; não editar migrations antigas.
- **Implementado (#101, branch `fix/issue-101-server-side-upload-validation`):**
  validação server-side antes do write nas três rotas `POST`
  `/api/uploads/listings`, `/api/uploads/avatar` e `/api/uploads/chat`
  (`src/app/api/uploads/*/route.ts`). Cada rota resolve a sessão com o client
  SSR user-scoped, valida MIME declarado, bytes efetivos, assinatura real e
  dimensões com o pipeline compartilhado
  (`src/lib/uploads/validate-image.ts:54` e o parser header-only
  `src/lib/uploads/image-header.ts`), e só então grava no Storage com path
  derivado de `auth.uid()`. Chat verifica
  `public.is_conversation_participant` antes do write. Limites por fluxo:
  listing/chat 5 MB, 16.384 px de lado e 200 MP; avatar 2 MB, 12.288 px e
  120 MP. A validação é **header-only**: prova estrutura e dimensões, não
  decodifica pixels nem faz malware scanning. Nenhuma migration, bucket ou
  policy foi alterada. O upload direto ao Storage continua aceito para
  bundles antigos (ver A9 no plano), então as policies seguem sendo a
  fronteira de autorização; a dívida remanescente é restringir writes a um
  caminho de servidor/signed upload em issue futura.
- **Implementado (#129, migration `0024_restrict_product_images_writes_to_server.sql`):**
  o bypass de upload direto ao Storage em `product-images` está fechado. A
  migration remove as policies de INSERT/UPDATE para `authenticated`
  (herdadas da 0016); sem policy que as conceda, o write direto com o
  cliente user-scoped é negado. A rota `POST /api/uploads/listings`
  continua sendo o único caminho de escrita e agora grava com o cliente
  service-role, após a validação de magic bytes. A dívida A9 do plano #101
  está quitada para `product-images`; `avatars` e `chat-images` mantêm suas
  policies atuais e são follow-up separado.
- See `docs/architecture/observability.md` for the reconciled #102/#101 specs;
  do not create issues here.

## Follow-up for issue #147

Migration `0025_make_product_images_private.sql` sets `product-images` to
private and scopes SELECT to specific Storage operations. Active listings
can expose images from their own seller's folder. An authenticated owner
can read, validate and clean up files in their own folder. The application
uses the user-scoped client in `GET /api/listing-images` and sends private,
uncacheable image responses. The migration retains the direct-write
restrictions from 0024. See [ADR-0013](../adr/0013-protect-listing-image-reads.md).
