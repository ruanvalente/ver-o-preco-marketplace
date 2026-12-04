# ADR-0011: Restrict product-images writes to the server route

## Status

Accepted

## Date

2026-12-04

## Context

Issue #129 found that upload validation for `product-images` lived in two
layers with different guarantees. The application route
(`POST /api/uploads/listings`) validates the real content server-side
(magic bytes, effective size, dimensions) before writing, but the bucket
policies from migration 0016 only checked the owner folder, a single path
segment and the file extension, plus the client-declared MIME type. Any
authenticated user could write directly to Supabase Storage from the
browser, bypassing the magic-byte validation entirely, and attach the
file to a listing (the association check only re-validated extension,
declared content type and size).

Issue #101 had deliberately left direct writes enabled for old client
bundles (A9) and deferred closing the bypass to this follow-up issue.
The effective upload path is the route: no application code writes to
`product-images` except `src/features/listings/services/listing-upload.service.ts`,
which the route calls after validation.

## Decision

- `POST /api/uploads/listings` writes with the service-role client
  (`src/lib/supabase/service-role.ts`), after validation. Session
  resolution, identity and path derivation still use the user-scoped SSR
  client and `auth.uid()`; only the Storage write uses the service role.
- Migration 0024 removes the authenticated INSERT and UPDATE policies for
  `product-images` from migration 0016. With RLS enabled and no granting
  policy, direct writes with the user-scoped client are denied, so the
  route is the only write path. No `service_role` policy is created: the
  service role bypasses RLS by design.
- SELECT policies from migration 0020 and the DELETE policy from
  migration 0016 are unchanged: public reads stay limited to images of
  active products, owners read their own, and owners can still delete
  their own objects (client cleanup of not-yet-persisted images and
  server cleanup of persisted images both use the user-scoped client).
- Scope is `product-images` only. The `avatars` and `chat-images`
  buckets keep their current policies; closing their direct-write paths
  is a separate follow-up.

## Alternatives Considered

### Re-validate at listing association time
- Pros: no policy change, no service-role use in the upload path.
- Cons: unlinked images have no `product_images` row, so the owner
  cannot download them through the user-scoped client (SELECT policies
  require a linked row); it would need the service role anyway. It also
  leaves junk files writable into the bucket.
- Rejected as the primary fix.

### Signed upload URLs issued by the server
- Pros: no upload body through the Next.js server.
- Cons: the server issues the URL before seeing any bytes, so content
  cannot be validated before the write.
- Rejected (already rejected in ADR-0009).

### Keep the bypass and record risk acceptance
- Pros: no breaking change for old client bundles.
- Cons: the bypass is exactly the finding of #129; old bundles have had
  the route as the documented path since #101 and deployments are atomic.
- Rejected.

## Consequences

- Every new `product-images` object was validated server-side before the
  write; direct writes are denied by policy.
- Client bundles that upload directly to Storage (pre-#101) now receive a
  policy error on INSERT/UPDATE. This is intentional.
- The upload route now requires `SUPABASE_SERVICE_ROLE_KEY` to be set on
  the server; if it is missing, uploads fail closed with the existing
  generic upload error.
- Validation remains header-only: it proves structure and dimensions, not
  full decodability and not malware-free content.
