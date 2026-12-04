# Ver-o-Preço --- Supabase Architecture

## 1. Purpose

This document defines how Supabase is used as the backend platform for
Ver-o-Preço.

Supabase provides:

- Authentication.
- PostgreSQL.
- Storage.
- Realtime.
- Row Level Security.

The frontend must treat Supabase as an infrastructure layer, not as a
replacement for domain boundaries.

## 2. Supabase Components

```text
Supabase
├── Auth
├── PostgreSQL
├── Storage
├── Realtime
└── RLS
```

## 3. Authentication

Use Supabase Auth for:

- Email/password registration.
- Login.
- Logout.
- Password recovery.
- Password reset.
- Session management.

The frontend must never implement its own authentication system.

### 3.1 Auth implementation

The auth module lives in `src/features/auth/` and follows these decisions:

- Credentials are submitted through Server Actions and validated on both the
  client (inline feedback) and the server (source of truth).
- Supabase sessions are refreshed in `proxy.ts` (Next.js 16 replaced
  `middleware.ts` with `proxy.ts`). Protected pages also call `requireUser`
  on the server, so route protection never depends only on the proxy.
- E-mail confirmation and password recovery links land on
  `/auth/callback`, which exchanges the PKCE code for a session.
- Registration sends `display_name` as user metadata. The `profiles` table
  remains owned by the `profile` module.
- Password reset requires the temporary session created by the recovery
  link; without it, the reset page shows an expired-link state.

Supabase Dashboard → Authentication → URL Configuration must include:

```text
Site URL:      <NEXT_PUBLIC_SITE_URL>
Redirect URLs: <NEXT_PUBLIC_SITE_URL>/auth/callback
```

`NEXT_PUBLIC_SITE_URL` is optional in local development; when it is not
set, the request host is used to build the redirect links.

## 4. Profiles

Supabase Auth manages authentication identities.

Application-specific user information belongs in:

```text
profiles
```

Suggested fields:

```text
id
display_name
avatar_path
phone
location
created_at
updated_at
```

The profile ID should reference the authenticated user's ID.

`migrations/0009_profile_auth_sync.sql` creates a profile after every insert to
`auth.users` and backfills existing users without one. It copies only
user-provided display metadata (`display_name` and `municipality`); that metadata
must never be used for authorization. The trigger function is `SECURITY
DEFINER`, owned by `postgres`, and uses an empty `search_path` with fully
qualified table names.

## 5. Database Entities

Initial database entities:

```text
profiles
categories
products
product_images
favorites
conversations
conversation_participants
messages
reports
notifications
```

Do not create all entities before the corresponding feature requires
them.

## 6. Products

Implemented in `migrations/0003_products.sql` as the public read domain.
Listing creation and seller mutations belong to the `listings` module, documented
in [listings.md](./listings.md).

```text
products
├── id
├── seller_id          → profiles(id)
├── category_id        → categories(id)
├── title
├── description
├── price              numeric(12, 2)
├── condition          new | like_new | excellent | good
├── city
├── neighborhood       nullable
├── status             draft | active | paused | sold | removed
├── created_at
└── updated_at
```

`city` and `neighborhood` are stored separately; the UI renders
`City - Neighborhood`. Contact phone/e-mail are intentionally not part of the
public read model — contact happens through chat.

`categories` holds the reference data (`slug`, `name`, `sort_order`) and is
publicly readable. `category_listing_counts` is a `security_invoker` view that
exposes active product counts per category, so the catalog never fetches every
product to render a badge.

Catalog reads use explicit column lists defined in
`features/products/utils/product-mappers.ts`. Public reads are tagged
`products:list` and invalidated by listing Server Actions; favorite state is
read per request in dynamic components and does not share this cache. See
[issue #17 plan](../plans/013-issue-17-catalog-audit.md). The partial
`(city, created_at DESC) WHERE status = 'active'` index added by
`migrations/0011_products_catalog_index.sql` supports city filtering with
newest-first ordering; the home query is covered by the existing
`products_active_created_at_idx`.

## 7. Product Status

```text
draft
active
paused
sold
removed
```

Only `active` products appear in the public marketplace. Public queries always
filter by `status = 'active'`; RLS enforces the same rule server-side, so the
status sent by a client is never trusted.

## 8. Product Images

Use:

```text
product_images
├── id
├── product_id         → products(id) ON DELETE CASCADE
├── storage_path
├── alt_text
├── sort_order
├── is_primary
└── created_at
```

Images live in the private `product-images` bucket.
`0016_product_images_bucket_limits.sql` configures
`file_size_limit = 5242880` (5 MB) and
`allowed_mime_types = ['image/jpeg','image/jpg','image/png','image/webp']`.
Migration 0025 allows downloads of images linked to active listings by
their owning sellers. Owners can also download and remove files from their
folders. Migration 0024 reserves uploads for the validated application route.
A partial unique index guarantees at most one primary image per product.

Image sets are replaced through `replace_product_images(UUID, JSONB)` from
`migrations/0004_listing_images.sql`. The function runs as
`SECURITY INVOKER`, re-checks ownership and replaces delete/insert inside a
single transaction, so the listing never reaches a state without a primary
image. The listings service validates uploaded paths and files before calling
it; see [listings.md](./listings.md).

### Applying the products schema

```bash
# Apply the schema with the Supabase SQL editor or psql.
psql "$DATABASE_URL" -f migrations/0003_products.sql

# Listings image replacement (after 0003).
psql "$DATABASE_URL" -f migrations/0004_listing_images.sql

# Product-images bucket hardening: size/MIME limits and path shape (after 0003).
psql "$DATABASE_URL" -f migrations/0016_product_images_bucket_limits.sql

# Favorites (after 0004).
psql "$DATABASE_URL" -f migrations/0005_favorites.sql

# Public profile avatars and owner-scoped Storage policies (after 0005).
psql "$DATABASE_URL" -f migrations/0006_profile_avatars.sql

# Listing-scoped chat, RLS, private image storage and Realtime (after 0006).
psql "$DATABASE_URL" -f migrations/0007_chat.sql

# Break the chat/product RLS dependency cycle (after 0007).
psql "$DATABASE_URL" -f migrations/0008_chat_rls_recursion_fix.sql

# Create and backfill profiles for Supabase Auth users (after 0008).
psql "$DATABASE_URL" -f migrations/0009_profile_auth_sync.sql

# Chat signed URL authorization RPC (after 0009).
psql "$DATABASE_URL" -f migrations/0010_chat_signed_url_authorization.sql

# Composite catalog index for city filters plus newest-first ordering (after 0003).
psql "$DATABASE_URL" -f migrations/0011_products_catalog_index.sql

# Seller chat counters in a single round-trip (after 0007).
psql "$DATABASE_URL" -f migrations/0012_seller_chat_metrics.sql

# Full-text search: generated tsvector, GIN index, synonyms and RPCs (after 0012).
psql "$DATABASE_URL" -f migrations/0013_full_text_search.sql

# Qualify the matches CTE columns in both search RPCs (after 0013).
psql "$DATABASE_URL" -f migrations/0014_fix_search_ambiguous_id.sql

# Development seed (creates its own demo seller; no profile required).
psql "$DATABASE_URL" -f seeds/0001_products.sql
```

The seed is idempotent and attaches demo listings to a dedicated demo user
(demo@example.test) created by the seed itself. It
uses local images under `public/products/` so the catalog works without
uploading files to Storage.

Apply `migrations/0015_tighten_fuzzy_search.sql` after 0013 once the fuzzy
fallback needs whole-word matching. It recreates both search RPCs in full, so
it can be applied on top of 0013 or 0014.

## 9. Storage

Initial storage areas:

```text
product-images
avatars
chat-images
```

### Product Images

The application downloads files through `GET /api/listing-images` with the
caller's session, so each application request can evaluate the Storage RLS
policies. See [ADR-0013](../adr/0013-protect-listing-image-reads.md).

### Avatars

Profile avatars use a dedicated public `avatars` bucket. Object keys follow
`<auth.uid()>/avatar.<extension>`; the `storage.objects` policies allow public
reads only for avatar-shaped paths, while insert, update, and delete are
restricted to the authenticated owner. The 2 MB limit and accepted image MIME
types are configured on the bucket in `migrations/0006_profile_avatars.sql`.

Do not make the private `veropreco` bucket public to serve avatars.

### Chat Images

The private `chat-images` bucket limits uploads to 5 MB and JPEG, PNG or WebP.
Object paths use `<conversation_id>/<auth.uid()>/<uuid>.<extension>`. Storage
policies grant read access only to conversation participants and restrict
uploads/deletion to the authenticated participant's own folder. The browser
uses short-lived signed URLs; the bucket must never be made public.

## 10. Row Level Security

RLS is mandatory.

The frontend must never be considered the final authorization layer.

### Profiles

Users can update their own profile.

Users should only access profile fields intended to be public.

### Products

Public users can read active products.

Authenticated users can create products.

Users can update and delete only products where:

```text
products.seller_id = auth.uid()
```

### Favorites

The `favorites` table stores a unique `(user_id, product_id)` pair and its
creation time. Users can only read and delete their own records; inserts must
belong to the authenticated user and reference an active product. The feature
loads favorite product IDs in one query per displayed group, and the favorites
page joins only active public products.

### Conversations

Users can only access conversations where they are participants.

### Messages

Users can only access messages belonging to conversations in which they
participate.

## 11. Realtime

Supabase Realtime should be used for:

### Chat

- New messages.
- Message updates.
- Read status.

### Presence

- Online/offline state.

### Typing

Typing indicators can use realtime presence/broadcast mechanisms rather
than persistent database records.

Do not persist transient typing state unless there is a clear
requirement.

## 12. Conversation Model

A conversation should have a product context.

Conceptually:

```text
products
   │
   ▼
conversations
   │
   ├── buyer
   ├── seller
   │
   ▼
messages
```

Suggested entities:

```text
conversations
conversation_participants
messages
```

A conversation should not exist independently from its product context
in the MVP.

`migrations/0007_chat.sql` implements conversations with a buyer, seller and
product. A unique `(product_id, buyer_id)` constraint reuses one conversation
per buyer and listing. The `get_or_create_conversation` function derives the
seller from an active listing and runs as the caller, so RLS remains in force.
Participants can still read their product context after its status changes.
The `get_chat_conversations` function returns a bounded, participant-scoped
inbox summary including the latest message and unread count.

`get_seller_chat_metrics` in `migrations/0012_seller_chat_metrics.sql` returns
the seller's conversation, received-message and unread-message counters in a
single call. It runs as `SECURITY INVOKER`, so RLS stays in force, and checks
`p_seller_id` against `auth.uid()` inside the function as defense in depth.

`migrations/0008_chat_rls_recursion_fix.sql` replaces the product participant
policy's inline query of `conversations` with a narrowly scoped boolean helper.
The helper is owned by `postgres`, runs with a fixed `search_path` and
`row_security = off`, and returns only whether the current authenticated user
participates in a conversation for that product. This breaks the recursive RLS
dependency while preserving participant-only access to inactive listing
context; it does not grant users direct table access.

Chat Server Actions (`chat.actions.ts`) repeat the participation check on the
server through `is_conversation_participant` before reading or writing
messages. It is a defense-in-depth check on top of RLS: the RPC reads
`auth.uid()` from the session and fails closed when the conversation is
someone else's, missing, or when the lookup is unavailable. The conversation
page keeps using `getConversation` for access control, so no extra RPC runs on
page load.

## 13. Message Model

Suggested fields:

```text
messages
├── id
├── conversation_id
├── sender_id
├── message_type
├── content
├── attachment_path
├── created_at
└── read_at
```

Possible message types:

```text
text
image
```

Text is plain text (up to 2,000 characters); an image message stores only a
private Storage path. RLS ties `sender_id` to the authenticated user and the
conversation, and the read-state trigger permits recipients to set `read_at`
once without changing message content.

## 14. File Upload Security

Validate uploads before storing them.

Consider:

- MIME type.
- File extension.
- Maximum size.
- Image dimensions.
- Upload ownership.
- Storage policy.

Never trust a file extension supplied by the client.

## 15. Database Access Pattern

Avoid putting large Supabase queries directly inside UI components.

Preferred:

```text
Component
    ↓
Hook / Server Action
    ↓
Feature Service
    ↓
Supabase
```

Example:

```text
ProductPage
    ↓
useProduct()
    ↓
products.service.ts
    ↓
Supabase
```

## 16. Server and Browser Clients

Use the correct Supabase client depending on execution context.

Browser interactions should use the browser-safe client.

Server-side operations should use the server-compatible client.

The Supabase service-role key must never be exposed to browser code.

## 17. Environment Variables

Only public configuration may use client-exposed variables.

Never expose:

```text
SUPABASE_SERVICE_ROLE_KEY
```

to the browser.

Environment configuration should be centralized and validated.

## 18. Migrations

All schema changes must be versioned.

Use migrations for:

- Tables.
- Columns.
- Indexes.
- Constraints.
- RLS policies.
- Functions.
- Triggers.

Never depend on undocumented manual dashboard changes for
application-critical schema.

### Public Data API privileges

`migrations/0018_public_table_privileges.sql` resets implicit API-role grants
on the nine application tables and the `security_invoker` category-count view,
then declares only the operations used by the app:

| Object | anon | authenticated | service_role |
| --- | --- | --- | --- |
| profiles | SELECT (id, display_name, avatar_path, location, created_at, updated_at) | SELECT (same columns), INSERT, UPDATE | none |
| categories | SELECT | SELECT | none |
| products, product_images | SELECT | SELECT, INSERT, UPDATE, DELETE | none |
| favorites | none | SELECT, INSERT, DELETE | none |
| conversations | none | SELECT, INSERT | none |
| messages | none | SELECT, INSERT, UPDATE (`read_at` only) | none |
| product_search_synonyms, category_listing_counts | SELECT | SELECT | none |
| web_vital_events | none | none | INSERT |

Favorites' `ignoreDuplicates` upsert uses `ON CONFLICT DO NOTHING`, not UPDATE.
Web vitals use a server-only service-role client. No application sequence is
created (UUID keys), so no sequence grant is required. Function grants remain
in their existing migrations; the migration does not change their signatures
or RLS policies. Future tables and sequences must declare grants in their own
migrations. Default ACLs are intentionally left alone: they are owner-specific
and may differ between hosted and local installations. A new object must not
depend on inherited default privileges.

Since migration 0023 (`#121`), `profiles` SELECT is granted per column
instead of at table level: the "Anyone can read public profiles" policy
still allows all rows, but the Data API can only return the six public
columns listed above. A column added later has no grant and is not readable
until a migration explicitly grants it. Never re-grant table-level SELECT
on `profiles` to `anon` or `authenticated` — that would silently reopen
every column, including future ones.

## 19. Indexing

Add indexes based on real query patterns.

Likely candidates include:

```text
products.status
products.category_id
products.seller_id
products.created_at
favorites.user_id
messages.conversation_id
messages.created_at
conversation_participants.user_id
```

Do not add indexes blindly.

Review query plans as the dataset grows.

## 20. Search

Search uses native PostgreSQL full-text search (no vector/embeddings pipeline):

- `products.search_vector` is generated from title (weight A) and description
  (weight C) with `unaccent` and the `portuguese` configuration, backed by a GIN
  index.
- `search_products` and `search_owner_listings` are `SECURITY INVOKER` RPCs;
  they apply RLS, weight title above description, expand curated aliases from
  `product_search_synonyms` and fall back to `pg_trgm` similarity only when no
  FTS match exists.
- Search parameters stay in the URL. With a term, `sort=relevance` is the
  default; without one, `sort=recent` remains the default.

Example:

```text
/products?q=iphone&category=celulares&sort=relevance
```

For a much larger corpus, re-evaluate relevance tuning or a dedicated search
solution. Do not add embeddings without a semantic-use case.

## 21. Pagination

Never fetch the entire marketplace dataset.

Use pagination or another bounded query strategy.

Product listings should have:

- Explicit page size.
- Stable ordering.
- Appropriate indexes.

## 22. Realtime Subscription Rules

Realtime subscriptions must be scoped narrowly.

Do not subscribe an entire application to all messages.

Example:

```text
Current conversation
        ↓
Subscribe only to relevant events
```

Unsubscribe when the component or route no longer requires the
subscription.

Migration `0007_chat.sql` adds only `public.messages` to
`supabase_realtime`. The application subscribes to messages for one
`conversation_id` and uses private `conversation:<uuid>` channels for
participant-only presence and typing broadcasts.

## 23. Security Checklist

Before considering Supabase integration complete:

```text
[ ] Auth configured
[ ] Profiles protected
[ ] Product RLS configured
[ ] Listing ownership enforced
[ ] Favorites protected
[ ] Conversations protected
[ ] Messages protected
[ ] Chat actions re-check conversation participation
[ ] Storage policies configured
[ ] Chat images protected
[ ] Service role key not exposed
[ ] Upload validation implemented
[ ] Database migrations versioned
[ ] Sensitive fields reviewed
```

## 24. Development Order

Supabase implementation should follow the application phases:

```text
Foundation
    ↓
Auth
    ↓
Profiles
    ↓
Products
    ↓
Listings
    ↓
Favorites
    ↓
Chat
    ↓
Notifications
    ↓
Security hardening
```

Do not build the entire database schema before implementing the
corresponding modules.

## 25. Guiding Principle

Supabase should provide reliable infrastructure while the application
retains clear domain boundaries.

The frontend should not become a collection of arbitrary Supabase
queries.

Database access, authorization, storage and realtime behavior must
remain understandable, testable and aligned with the feature/module
architecture.
