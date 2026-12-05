# ADR-0015: Revalidate orphan candidates before deleting them

## Status

Accepted

## Date

2026-12-05

## Context

`cleanupOrphanListingImages` read the referenced `storage_path` values once
at the start of the run and deleted orphan candidates in batches
afterwards. `createListing` reuses uploads from earlier failed attempts
without an age restriction, so a retry that referenced an old upload
between the snapshot and its deletion lost the file: the sweep deleted an
image that had become referenced again.

## Decision

- Before removing each batch, re-read only that batch's paths from
  `product_images` (`WHERE storage_path IN (...)`, served by the
  `product_images_storage_path_idx` index) and delete only the paths that
  are still unreferenced. Paths that became referenced are counted in the
  additive `revalidatedSkipped` result field.
- Fail closed: if the revalidation query fails, the run aborts with an
  error instead of deleting without revalidating.
- The residual window between revalidation and removal is milliseconds
  (TOCTOU) and is declared, not hidden. The 24h grace period remains as a
  second defense for recent uploads. Dry-run default, manual `--apply`,
  retry and the per-run deletion limit are unchanged.

## Consequences

Each apply run issues one extra indexed query per deletion batch, which is
cheap relative to the bucket scan. A transient database error during
revalidation now aborts the whole run instead of deleting the remaining
batches; the operator re-runs the sweep. A reference created in the
millisecond window between revalidation and removal can still be deleted;
that case is accepted and documented here.

## References

- [ADR-0011: Restrict product-images writes to server](0011-restrict-product-images-writes-to-server.md)
- [ADR-0013: Authorize listing image downloads with Storage RLS](0013-protect-listing-image-reads.md)
