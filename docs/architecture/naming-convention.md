# Ver-o-Preço --- Naming Convention

## 1. Purpose

This document records the file-naming roles adopted by the Phase 22 refactor
(issues #75--#84) and the language rule for code comments. It applies to new
files and to files whose responsibility materially changed; it is not a
license to rename the rest of the repository.

## 2. Role suffixes

| Role | Convention | Example |
| --- | --- | --- |
| UI | `*.ui.tsx` | `listing-form-fields.ui.tsx`, `product-page-out-of-range.ui.tsx` |
| Widget | No suffix in use; a widget is a composed block that orchestrates smaller UI pieces and may own local state | `products-catalog.tsx` |
| Hook | `use-*.ts`, inside `features/<feature>/hooks/` | `use-chat-realtime.ts`, `use-send-chat-message.ts` |
| Service | `*.service.ts`, inside `features/<feature>/services/` | `chat.service.ts`, `chat-client.service.ts` |
| Utility | Plain kebab-case filename inside `utils/`; no blanket `.utils.ts` suffix | `catalog-options.ts`, `auth-notice.ts` |
| Actions | `*.actions.ts`, inside `features/<feature>/services/` | `listing.actions.ts`, `profile.actions.ts` |
| Server Component | Plain descriptive filename; route files keep their Next.js reserved names | `public-profile-page.tsx`, `page.tsx` |

The suffixes describe a responsibility, not a directory-only label. A UI file
renders its inputs and owns no service queries. A widget composes UI pieces and
data-bound sections. A hook owns browser state, effects or subscriptions. A
service owns data access and domain rules; `chat-client.service.ts` is the
explicit browser-side counterpart of the server service. A utility is a pure
helper with no feature-wide state. An actions file exposes Server Actions and
keeps authorization on the server. A Server Component resolves data on the
server and passes plain props to the view.

## 3. Rename rule

Rename a file only when its responsibility changes. Do not rename for
cosmetic consistency: preserve public names, props, exports, ARIA attributes,
copy and the Server/Client boundary when behavior is unchanged.

Next.js reserved route filenames (`page.tsx`, `layout.tsx`, `template.tsx`,
`loading.tsx`, `error.tsx`, `not-found.tsx`, `default.tsx`, `route.ts`) are
never renamed as part of a refactor. The existing `*.actions.ts` suffix is
kept as-is; it is not shortened to `*.action.ts` or moved to a generic
`actions.ts`.

## 4. Language rule

Code comments are written in **English**. UI copy stays strictly in **pt-BR**:
labels, headings, placeholders, error messages, links, accessible names and
test-visible text are not translated. Historical documentation, including
`docs/codebase-audit/*` and earlier plans, is left unchanged.

## 5. Scope exception (decision A1)

Issue #84 translates comments only in files that are new or materially
changed by issues #75--#83. Portuguese comments in untouched files remain as
they are by explicit scope decision; they are outside this delivery and were
not swept repo-wide. A file changed later should have its comments brought to
English at that time, following section 4.
