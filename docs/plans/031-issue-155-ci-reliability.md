# Issue #155: CI reliability and turnaround

## Scope

Run the synthetic E2E infrastructure harness once, alongside typecheck,
lint, unit tests and build. E2E and Live Policies still require a successful
harness and run on separate runners with independent local Supabase stacks.
Keep the existing check names, SQL assertions, Playwright suites, Vercel
integration, and fork placeholders. No secrets, migrations, deployment,
branch-protection changes, or new application dependencies.

Pin the Supabase CLI release and the existing setup action revision so
retries do not resolve an unversioned release. Replace the signal test's
fixed startup delay with a bounded readiness handshake. Upload the mock
harness's output on failure; leave the existing Playwright artifacts intact.
Cancel superseded runs for the same PR or branch and event, and time-box jobs.

## Baseline and acceptance

On 2026-12-05 the E2E harness step took 1:28–1:33 in runs
[47536833291](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47536833291)
and [47544701210](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47544701210).
The Playwright E2E execution took 28–33 seconds. These runs are a step-level
sample, not a representative pipeline percentile. The issue also reports
E2E jobs of 4–6 minutes and end-to-end runs exceeding 10 minutes.

Initial targets, measured from GitHub Actions job start to completion:

| Check | Target median |
|---|---:|
| Typecheck, lint, test, build | ≤ 2m |
| E2E infrastructure harness | ≤ 90s |
| E2E (Playwright), excluding the prerequisite | ≤ 4m |
| Live policies (Storage + realtime RLS), excluding the prerequisite | ≤ 4m |
| CI workflow, including queueing and all four jobs | ≤ 7m |

Track Vercel separately and keep its check green. Compare at least five
successful PR runs before and after; report cache hit/miss, whether a run
was retried, workflow p50 and slowest run. Investigate if any measured
workflow exceeds 10m. Validate cold and warm dependency caches; do not add
browser caching or Playwright sharding unless the Playwright execution
itself becomes a bottleneck. Extra shards would currently repeat the
browser and Supabase setup for a ~30-second suite.

Before merge, confirm all existing checks and the new harness pass on the
PR, and verify that a failed harness fails both dependent check names
rather than reporting them as skipped. After rollout, watch for recurring
infrastructure failures for two weeks before declaring stability.

## References

- [GitHub Actions: required checks and dependent jobs](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
- [Playwright: CI, browser cache, and sharding](https://playwright.dev/docs/ci)
- [Supabase CLI v3.5.0](https://github.com/supabase/cli/releases/tag/v3.5.0)
