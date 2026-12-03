# Issue #96 - published legal content

## Scope

Replace the three public legal placeholders with versioned Portuguese copy:
privacy, terms and cookies. Keep the existing routes and visual language, add
a reusable published-document wrapper, and update focused tests.

## Files

- Modify: `src/app/(public)/privacy/page.tsx`
- Modify: `src/app/(public)/terms/page.tsx`
- Modify: `src/app/(public)/cookies/page.tsx`
- Modify: `src/features/legal/components/legal-page.tsx`
- Modify: `src/features/legal/tests/legal-page.test.tsx`

## UX

No redesign. Preserve the public legal layout and return-home action. Improve
document readability with semantic headings, lists and links, a visible
update date and focusable keyboard navigation as provided by native elements.

## PO

Public visitors must see final-copy drafts for privacy, terms and cookies.
The copy must describe only capabilities evidenced by the product and avoid
inventing legal entities, addresses or service claims. Placeholder wording
must disappear.

## Acceptance

Given a visitor opens `/privacy`, `/terms` or `/cookies`, they see a page
heading, update date and document content, and the placeholder message is
absent. Internal links and the return-home link remain keyboard-accessible.
Tests assert the key sections and links without freezing every prose sentence.
The four project quality gates pass.
