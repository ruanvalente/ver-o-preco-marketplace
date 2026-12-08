# Issue #128 — Product detail lookup and identifier types

- Share one request-local React cache wrapper between product metadata and the detail Server Component, preserving the service's existing Next.js cache tags and lifetime.
- Narrow identifiers in the category and listing service responses before returning or consuming them. Keep the current service errors and the listing draft/publish flow.
- Verify the product page metadata and error states, category response mapping, and listing creation. Run typecheck, lint, tests, and build.
- Keep the workflow, database schema, and formatter configuration out of this change.
