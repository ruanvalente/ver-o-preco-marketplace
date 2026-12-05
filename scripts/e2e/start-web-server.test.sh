#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/e2e-server-key.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/bin" "$tmp/stack"
touch "$tmp/stack/.e2e-workspace-owned"

cat >"$tmp/bin/supabase" <<'MOCK'
#!/bin/bash
set -euo pipefail
test "$*" = "status -o env --workdir $E2E_WORKSPACE"
: > "$CLI_CALLED"
printf 'export API_URL="%s"\n' "${MOCK_LOCAL_URL:-http://127.0.0.1:54321}"
case "${MOCK_KEY_TYPE:-legacy}" in
  legacy) printf 'export SERVICE_ROLE_KEY="fake-fixture"\n' ;;
  modern) printf 'export SECRET_KEY="fake-fixture"\n' ;;
esac
MOCK
cat >"$tmp/bin/bun" <<'MOCK'
#!/bin/bash
set -euo pipefail
test "$*" = 'run start -- -H localhost -p 3000'
test "${SUPABASE_SERVICE_ROLE_KEY:-}" = "${EXPECTED_CHILD_KEY:-fake-fixture}"
test -z "${NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY:-}"
: > "$SERVER_CALLED"
MOCK
chmod +x "$tmp/bin/"*

export PATH="$tmp/bin:$PATH"
export E2E_REAL=1 E2E_WORKSPACE="$tmp/stack"
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
export CLI_CALLED="$tmp/cli-called" SERVER_CALLED="$tmp/server-called"
unset SUPABASE_SERVICE_ROLE_KEY NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY DOCKER_HOST
start() { bash "$ROOT/scripts/e2e/start-web-server.sh"; }

for key_type in legacy modern; do
  rm -f "$SERVER_CALLED"
  MOCK_KEY_TYPE="$key_type" start > "$tmp/output" 2>&1
  test -f "$SERVER_CALLED"
  test ! -s "$tmp/output"
  test -z "${SUPABASE_SERVICE_ROLE_KEY:-}"
done

rm -f "$SERVER_CALLED"
SUPABASE_SERVICE_ROLE_KEY=ignored-inherited-fixture start > "$tmp/output" 2>&1
test -f "$SERVER_CALLED"
test ! -s "$tmp/output"
rm -f "$SERVER_CALLED"

if MOCK_KEY_TYPE=missing start > "$tmp/output" 2>&1; then exit 1; fi
test ! -f "$SERVER_CALLED"
grep -q 'did not supply a server key' "$tmp/output"

if MOCK_LOCAL_URL=http://127.0.0.1:55555 start > "$tmp/output" 2>&1; then exit 1; fi
test ! -f "$SERVER_CALLED"
grep -q 'does not match the local stack' "$tmp/output"
if grep -q 'fake-fixture' "$tmp/output"; then exit 1; fi

rm -f "$CLI_CALLED"
if NEXT_PUBLIC_SUPABASE_URL=https://remote.invalid start > "$tmp/output" 2>&1; then exit 1; fi
test ! -f "$CLI_CALLED"
test ! -f "$SERVER_CALLED"
grep -q 'Supabase API must be local' "$tmp/output"

if E2E_WORKSPACE="$tmp/unowned" start > "$tmp/output" 2>&1; then exit 1; fi
test ! -f "$CLI_CALLED"
test ! -f "$SERVER_CALLED"
grep -q 'expected an owned local Supabase workspace' "$tmp/output"
