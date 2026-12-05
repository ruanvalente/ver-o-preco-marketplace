#!/usr/bin/env bash
set +x
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

if [ "${E2E_REAL:-0}" != 1 ]; then
  exec bun run start -- -H localhost -p 3000
fi

# shellcheck source=scripts/e2e/docker-runtime.sh
. "$ROOT/scripts/e2e/docker-runtime.sh"
e2e_resolve_docker_runtime || exit 1
workspace="${E2E_WORKSPACE:-$ROOT/.e2e/supabase}"
if [ ! -f "$workspace/.e2e-workspace-owned" ] || [ -L "$workspace/.e2e-workspace-owned" ]; then
  echo "E2E: expected an owned local Supabase workspace." >&2
  exit 1
fi

configured_url="${NEXT_PUBLIC_SUPABASE_URL:-}"
if [[ ! "$configured_url" =~ ^http://(127\.0\.0\.1|localhost|\[::1\]):[0-9]+$ ]]; then
  echo "E2E: the Supabase API must be local." >&2
  exit 1
fi

if ! status="$(supabase status -o env --workdir "$workspace" 2>/dev/null)"; then
  echo "E2E: could not read the local Supabase status." >&2
  exit 1
fi
read_status_value() {
  sed -n -e "s/^export //; s/^$1=//p" <<<"$status" | tr -d '"' | sed -n '1p'
}
local_url="$(read_status_value API_URL)"
if [ "$configured_url" != "$local_url" ]; then
  echo "E2E: configured Supabase API does not match the local stack." >&2
  exit 1
fi
key="$(read_status_value SERVICE_ROLE_KEY)"
if [ -z "$key" ]; then
  key="$(read_status_value SECRET_KEY)"
fi
unset status
if [[ ! "$key" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "E2E: the local stack did not supply a server key." >&2
  exit 1
fi

# Only the web server receives this key. Never export it to Playwright,
# the build, GitHub Actions job env, or a public Next.js variable.
SUPABASE_SERVICE_ROLE_KEY="$key" exec bun run start -- -H localhost -p 3000
