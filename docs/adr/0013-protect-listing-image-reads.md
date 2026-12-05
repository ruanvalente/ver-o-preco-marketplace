# ADR-0013: Authorize listing image downloads with Storage RLS

## Status

Accepted

## Date

2026-12-04

## Context

The public `product-images` bucket served a draft image to an anonymous
caller in the live policy job for PR #138. Public object downloads use the
bucket visibility setting, so the read policies from migration 0020 did
not take effect for those downloads.

## Decision

- Keep the bucket private and allow Storage object downloads only for active
  listings that link to an object in the seller's own folder, or for the
  authenticated owner of the top-level folder. Scope SELECT to downloads
  and, for the owner, image metadata validation and the two deletion operations.
- Serve listing images from a same-origin route using the caller's Supabase
  client. The response is private and uncacheable. The upstream request uses a
  per-request cache nonce, and the Next.js optimizer excludes this route.
- Keep the application upload path from ADR-0011. Owner access covers files
  before attaching them to a listing and after removing their metadata.

## Consequences

Each application image request fetches from Storage, increasing server and
upstream traffic compared with serving shared CDN objects. Local seed images
and externally hosted images continue to use their stored URLs.

API users cannot issue fresh signed URLs for listing images. Existing direct
Storage and optimization URLs may already be cached, and existing signed URLs
can have remaining validity. Verify those paths through the hosted CDN
when rolling out the migration. Keep the bucket private on rollback and
retain a route-aware version of the application.

## References

- [Issue #147](https://github.com/ruanvalente/ver-o-preco-marketplace/issues/147)
- [Supabase Storage operation helpers](https://supabase.com/docs/guides/storage/schema/helper-functions)
- [Supabase Smart CDN](https://supabase.com/docs/guides/storage/cdn/smart-cdn)
