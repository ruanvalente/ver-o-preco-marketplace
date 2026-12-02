# ADR-0009: Server-side upload validation through Route Handlers

## Status

Accepted

## Date

2026-12-02

## Context

Image uploads for listings, avatars and chat went straight from the browser to Supabase Storage. The application only validated the client-controlled `File.type`, `File.size` and filename extension, and Storage policies enforced bucket MIME/size/path rules without inspecting the bytes. That allowed content spoofing, bypassed UI checks and left image dimensions unbounded. Issue #101 requires declared MIME, real signature, effective size and dimensions to be validated on the server before the Storage write, while keeping RLS as the authorization boundary and adding no dependency.

## Decision

Uploads go through three Next.js Route Handlers (`POST /api/uploads/listings`, `/api/uploads/avatar`, `/api/uploads/chat`) running on the Node runtime. Each handler resolves the session with the `@supabase/ssr` server client, validates the uploaded bytes with a shared header-only parser in `src/lib/uploads/`, and only then writes to Storage with the same user-scoped client. Service-role credentials are never used and the existing bucket policies stay unchanged.

The parser is implemented in the repository, without a new dependency. It reads JPEG (SOF families), PNG (IHDR/IEND with CRC) and WebP (VP8/VP8L/VP8X) headers, rejects truncated or inconsistent structures, and derives width/height. Declared MIME must belong to the flow allowlist and match the detected family; the server derives the extension (`jpg`/`png`/`webp`) and canonical content type. Paths are always derived from `auth.uid()`; chat additionally checks conversation participation before the write. Route Handlers were chosen over Server Actions because Server Actions have a default 1 MB body limit, redirect semantics and page-bound contracts, while Route Handlers provide explicit JSON/status contracts for uploads and are directly testable as UI bypasses.

`getAuthRedirectTarget` is guarded so `/api/*` is never redirected to login; API requests receive JSON errors instead. The proxy stays in the matcher so Supabase sessions are refreshed. No `next.config.ts` change is needed because the default 10 MB proxy body buffer covers the 5 MB upload ceiling. The handlers rely on the default Node.js runtime: an explicit `runtime = "nodejs"` export is rejected when `cacheComponents` is enabled, and Route Handlers already default to Node.js.

## Alternatives Considered

### Server Actions
- Pros: colocated with existing actions.
- Cons: default 1 MB body limit, redirect-based session handling, less explicit HTTP semantics for 413/415, harder to test direct payload bypass.
- Rejected.

### Signed upload URLs issued by the server
- Pros: no upload body through the Next server.
- Cons: the server issues the URL before seeing any bytes, so content cannot be validated before the write.
- Rejected.

### Client-side validation only
- Pros: no server changes.
- Cons: never a security boundary; direct Storage calls bypass it.
- Rejected.

### New image-parsing dependency
- Pros: less parser code.
- Cons: requires explicit user approval, which was not granted; header parsing for three formats is small and testable in-repo.
- Rejected for this issue.

### Disabling direct Storage INSERTs in this issue
- Pros: closes the legacy bypass sooner.
- Cons: requires a policy migration, breaks old client bundles and exceeds the approved scope.
- Deferred to a follow-up issue.

## Consequences

- Every new upload is validated before write; legacy direct uploads remain possible until a future policy hardening.
- Validation is header-only: it proves structure and dimensions, not full decodability and not malware-free content.
- JPEG/PNG/WebP are parsed with bounded scans and fail closed; one new human-readable message per flow covers unreadable images.
- RLS remains the authorization boundary; a path bug still fails in the database.
- Dimension caps are per flow and stored as feature constants, adjustable without touching the shared parser.
