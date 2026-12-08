# Issue #126 — Secret scanning and dependency updates

## Scope

- AC-01. Run a separate GitHub Actions workflow on pushes and pull requests
  targeting `main` and `develop`. Scan commit patches with the official
  Gitleaks image pinned by OCI digest. The scanner uses the rules bundled
  with the image, reads a bare Git repository, and ignores in-line
  suppressions. The scanner container is offline with a read-only mount.
  CI reports only the scan outcome and creates no finding artifacts.
- AC-02. Schedule weekly Dependabot version updates for Bun and GitHub
  Actions, with up to three open version update PRs per ecosystem. The
  configuration takes effect on `main`, the repository's default branch.
  Verify the two ecosystems in GitHub after that branch receives the file.
- AC-03. Reuse the disposable Supabase instances in E2E and Live Policies.
  The workflow copies migrations from the checkout. On single initialization,
  the scripts verify the applied migration versions. The existing fallback
  performs a local reset.
- AC-04. The migration environment stays on the runner. The scanner does
  not need hosted database credentials. The existing `ci.yml`, check names
  and branch protection stay outside this change.

## Validation

Run `actionlint`, then check a clean Git range and a range containing a
synthetic credential added and deleted in separate commits. The latter
must fail without displaying the credential even when the changes include
proposed Gitleaks suppressions. On a finding, run Gitleaks locally for the
same commit range with `--redact=100 --verbose` to inspect locations. A normal push scans from its previous revision.
If that revision is unavailable, the scanner traverses the new revision's
reachable history. Pull requests require a resolvable base revision.

The [baseline CI run](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47897024901)
on `6247f24` verified single initialization in both
[E2E](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47897024901/job/146903035864)
and [Live Policies](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47897024901/job/146903035977),
with 42 and 5 tests passing respectively. Validate the new scanner in a
PR run on GitHub before integration.

## Rollout and rollback

Keep the changes on an isolated branch during the measurement window for
#155. If integration occurs during that window, record the merge as a new
measurement cutoff in #155. Reverting the scanner workflow and Dependabot
configuration restores the previous CI and update behavior. Review any
already-open Dependabot PRs separately. No database rollback is needed.

- [Gitleaks Git mode](https://github.com/gitleaks/gitleaks/tree/v8.30.1)
- [GitHub Dependabot configuration](https://docs.github.com/en/code-security/concepts/supply-chain-security/about-the-dependabot-yml-file)
