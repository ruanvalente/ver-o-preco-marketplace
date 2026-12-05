# Issue #147 — Private listing images

The `product-images` bucket serves public downloads before Storage evaluates
the read policies introduced in migration 0020. The live policy suite in
PR #138 reported HTTP 200 for a draft image. Baseline for this fix is
`develop` at `7177e8d`, with the live CI job from PR #138 included so it
validates the fix.

## Implementation

1. Set the bucket to private and keep Storage RLS as the read authorization
   boundary. Require an active listing and a path belonging to its seller
   for catalog access. Allow authenticated sellers to download, validate and
   remove files in their own folder. Restrict SELECT to those operations so
   API callers cannot generate signed links.
2. Serve stored listing images through a same-origin Next.js route using
   the caller's Supabase session. Preserve local and external image URLs.
   Serve private-bucket responses without shared caching or Next.js image
   optimization and use a per-request Storage cache nonce. Keep the existing
   upload response and editor flow.
3. Validate the route and update the live Storage/Realtime suite and its
   database guard. Run typecheck, lint, tests and build.

## Acceptance

- AC-01 — A guest opening an active listing can load its image.
- AC-02 — An anonymous visitor or a different account cannot load a draft
  image. A listing that leaves the active state loses public access.
- AC-03 — A seller can load their draft images, preview a new upload before
  it is linked and clean up their own files.
- AC-04 — Direct writes remain denied, including to the seller's own folder.
  The validated application upload still works.
- AC-05 — Listing images use the new read path across catalog, editor,
  favorites and chat. All five live policy tests and the quality gates pass.

## Rollout and rollback

Deploy the route-aware application immediately before applying the migration.
Verify the responses of previously public Storage and optimizer URLs through
the deployed CDN. Legacy signed links and cache entries may remain valid
until they expire.
Keep the bucket private during rollback and retain the route-aware image
handling so product images continue to respect Storage authorization.

The implementation follows the Supabase and Supabase Postgres Best Practices
skills and the bundled Next.js route handler and image documentation.
Validation uses the disposable local Supabase stack.
