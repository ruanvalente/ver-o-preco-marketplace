# ADR-0014: No public image URL for product metadata

## Status

Accepted

## Date

2026-12-05

## Context

The `product-images` bucket is private since migration 0025, and the live
policy test asserts that the legacy public Storage endpoint rejects those
URLs. `products.service.ts` still built public URLs with `getPublicUrl`
and fed them into Open Graph and JSON-LD metadata, so crawlers received
image URLs that return an error. The session-aware read route cannot
replace them: crawlers have no session and its response is
`Cache-Control: private, no-store`. The brand asset `/og-image.png`
referenced as a fallback by the layout, home, about, catalog and product
detail pages does not exist in the repository, so those pages emitted a
404 image URL as well.

## Decision

- Remove the `resolvePublicImageUrl` resolver from `products.service.ts`.
  `publicUrl` stays `null` on every mapped product image. The field and
  the mapper option remain as an extension point for a future public image
  source; no stub returning `null` was added.
- Product detail metadata and JSON-LD omit `images`/`image` entirely and
  use `twitter.card: "summary"`. No session-aware route URL and no brand
  fallback URL is ever emitted.
- Remove all references to `/og-image.png` from the layout and from the
  home, about, catalog and product detail pages. No brand asset is
  invented in this change; a real brand image is a design decision for the
  human gate.

## Consequences

Social and search previews for products and pages show no image until a
real public image source exists. The `publicUrl` field remains on the
product image model but is always `null` today; a future public source
must wire a resolver in the service and re-enable the metadata consumers.

## References

- Migration `0025_make_product_images_private.sql` (bucket privado)
- [ADR-0013: Authorize listing image downloads with Storage RLS](0013-protect-listing-image-reads.md)
