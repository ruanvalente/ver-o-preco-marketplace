#!/usr/bin/env bash
set -Eeuo pipefail
trap 'printf "E2E infrastructure harness failed at line %s (exit %s)\n" "$LINENO" "$?" >&2' ERR
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/ver-o-preco-e2e-test.XXXXXX")"
trap 'rm -rf "$TMP" "${EXTERNAL:-}"' EXIT INT TERM
export TMPDIR="$TMP"
TEST_WORKSPACE="$TMP/ver-o-preco-workspace/workspace"
mkdir -p "$(dirname "$TEST_WORKSPACE")"
BIN="$TMP/bin"; mkdir -p "$BIN"
cat >"$BIN/supabase" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
  start)
    test -f supabase/config.toml
    test -n "$(find supabase/migrations -name '*.sql' -print -quit)"
    # Issue #144: the redundant ALTER was removed from 0007_chat.sql, so
    # the workspace copy must never contain it.
    ! grep -Fqx 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;' supabase/migrations/0007_chat.sql
     test -s supabase/seed.sql
    if [ -n "${FAKE_START_BARRIER:-}" ]; then
      touch "$FAKE_START_BARRIER.ready"
      for ((attempt=0; attempt<200; attempt++)); do
        [ ! -e "$FAKE_START_BARRIER.release" ] || break
        sleep 0.1
      done
      test -e "$FAKE_START_BARRIER.release"
    fi
    printf '%s\n' 'Publishable | sb_publishable_fake' 'Secret | sb_secret_fake' 'Authorization: Bearer eyJabc.def.ghi' 'diagnostic: container did not start'
    exit "${FAKE_START_STATUS:-0}" ;;
  status) printf 'export API_URL="%s"\nexport ANON_KEY="sb_publishable_fake-key"\n' "${FAKE_API_URL:-http://127.0.0.1:54321}" ;;
  db)
     if [ "${2:-}" = "reset" ]; then
       test "${3:-}" = "--yes"
       # A reset restarts the API. Keep readiness assertions for this scenario
       # independent from requests made while starting the stack.
       if [ -n "${FAKE_CURL_LOG:-}" ]; then
         : >"$FAKE_CURL_LOG"
       fi
       if [ -n "${FAKE_HTTP_CODES_FILE:-}" ]; then
         printf '%s\n' 503 200 >"$FAKE_HTTP_CODES_FILE"
      fi
    fi
    exit 0 ;;
  stop)
    printf '%s\n' "$*" >>"${FAKE_SUPABASE_LOG:?}"
    exit 0 ;;
  *) exit 2 ;;
esac
EOF
cat >"$BIN/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
  info)
    printf 'DOCKER_HOST=%s\n' "${DOCKER_HOST:-}" >>"${FAKE_DOCKER_LOG:?}"
    exit "${FAKE_DOCKER_INFO_STATUS:-0}" ;;
  ps|volume|network)
    if [[ "${FAKE_DOCKER_INVENTORY_ERROR:-}" == "$1" ]]; then exit 2; fi
    if [[ "${FAKE_DOCKER_INVENTORY:-}" == "$1" ]]; then printf '%s\n' "supabase_ver-o-preco-e2e"; fi ;;
  exec)
    if [[ "${FAKE_MIGRATIONS_MISSING:-0}" != 1 ]]; then printf '%s\n' "${FAKE_MIGRATION_VERSIONS:?}"; fi ;;
  *) exit 2 ;;
esac
EOF
REAL_NODE="$(command -v node)"
export REAL_NODE
cat >"$BIN/node" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == */verify-seed.mjs ]]; then
  test -s "$2"
  test "$3" = "e2e_harness_0_0"
  test "${E2E_VERIFY_API_URL:-}" = "http://127.0.0.1:54321"
  test "${E2E_VERIFY_ANON_KEY:-}" = "sb_publishable_fake-key"
  exit "${FAKE_SEED_STATUS:-0}"
fi
exec "$REAL_NODE" "$@"
EOF
cat >"$BIN/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
 test "$1" = "--silent"
case " $* " in *" apikey: sb_publishable_fake-key "*) ;; *) exit 22 ;; esac
if [ -n "${FAKE_HTTP_CODES_FILE:-}" ]; then
  code="$(head -n1 "$FAKE_HTTP_CODES_FILE")"
  tail -n +2 "$FAKE_HTTP_CODES_FILE" >"$FAKE_HTTP_CODES_FILE.next"
  mv "$FAKE_HTTP_CODES_FILE.next" "$FAKE_HTTP_CODES_FILE"
else
  code="${FAKE_HTTP_CODE:-200}"
fi
 printf '%s | http_code=%s\n' "$*" "$code" >>"${FAKE_CURL_LOG:?}"
 printf '%s' "$code"
EOF
chmod +x "$BIN/"*
export PATH="$BIN:$PATH" FAKE_CURL_LOG="$TMP/curl.log" FAKE_DOCKER_LOG="$TMP/docker.log" \
  FAKE_SUPABASE_LOG="$TMP/supabase.log" E2E_RUN_ID=harness E2E_WORKER_ID=0
mkdir -p "$TMP/preexisting"
printf 'preserve-me\n' >"$TMP/preexisting/marker"

assert_no_temp_files() {
  test -z "$(find "$TMPDIR" -maxdepth 1 \( -name 'ver-o-preco-supabase-status.*' -o -name 'ver-o-preco-supabase-start.*' \) -print -quit)"
}
run_setup() {
  local status=0
  E2E_READINESS_TIMEOUT="${E2E_READINESS_TIMEOUT:-5}" E2E_WORKSPACE="${E2E_WORKSPACE:-$TEST_WORKSPACE}" \
    bash "$ROOT/scripts/e2e/supabase.sh" setup || status=$?
  assert_no_temp_files
  return "$status"
}

# An arbitrary pre-existing workspace without the ownership sentinel is never removed.
mkdir -p "$TMP/arbitrary"
printf 'keep\n' >"$TMP/arbitrary/marker"
if E2E_WORKSPACE="$TMP/arbitrary" bash "$ROOT/scripts/e2e/supabase.sh" setup >/dev/null 2>&1; then exit 1; fi
test "$(cat "$TMP/arbitrary/marker")" = "keep"
mkdir -p "$TMP/anchor" "$TMP/external"
printf 'keep\n' >"$TMP/external/marker"
EXTERNAL="$(mktemp -d "${TMPDIR:-/tmp}/e2e-external.XXXXXX")"
printf 'keep\n' >"$EXTERNAL/marker"
touch "$EXTERNAL/.e2e-workspace-owned"
if E2E_WORKSPACE="$TMP/anchor/../../$(basename "$EXTERNAL")" bash "$ROOT/scripts/e2e/supabase.sh" setup >/dev/null 2>&1; then exit 1; fi
test -f "$EXTERNAL/marker"
ln -s "$EXTERNAL" "$TMP/workspace-link"
if E2E_WORKSPACE="$TMP/workspace-link" bash "$ROOT/scripts/e2e/supabase.sh" setup >/dev/null 2>&1; then exit 1; fi
test -L "$TMP/workspace-link"
for forbidden in "$ROOT" "$HOME" /; do
  if E2E_WORKSPACE="$forbidden" bash "$ROOT/scripts/e2e/supabase.sh" setup >/dev/null 2>&1; then exit 1; fi
done
OWNED_WORKSPACE="$TMP/ver-o-preco-owned/owned"
mkdir -p "$OWNED_WORKSPACE"
printf 'old\n' >"$OWNED_WORKSPACE/old"
touch "$OWNED_WORKSPACE/.e2e-workspace-owned"
FAKE_HTTP_CODE=204 E2E_READINESS_TIMEOUT=5 E2E_WORKSPACE="$OWNED_WORKSPACE" \
  bash "$ROOT/scripts/e2e/supabase.sh" setup >/dev/null 2>&1
test ! -e "$OWNED_WORKSPACE/old"
# Teardown removes containers/volumes by project id instead of leaving exited
# containers that Kiri cannot restart.
: >"$FAKE_SUPABASE_LOG"
E2E_WORKSPACE="$OWNED_WORKSPACE" bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1
grep -Fqx 'stop --project-id ver-o-preco-e2e --no-backup --yes' "$FAKE_SUPABASE_LOG"
E2E_WORKSPACE="$OWNED_WORKSPACE" bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1
test ! -e "$OWNED_WORKSPACE"

# A symlink alias to an allowed, owned workspace resolves to the canonical
# target; stop removes only that target and never the alias's parent.
mkdir -p "$TMP/ver-o-preco-alias/target"
touch "$TMP/ver-o-preco-alias/target/.e2e-workspace-owned"
printf 'payload\n' >"$TMP/ver-o-preco-alias/target/payload"
ln -s "$TMP/ver-o-preco-alias/target" "$TMP/allowed-alias"
E2E_WORKSPACE="$TMP/allowed-alias" bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1
test ! -e "$TMP/ver-o-preco-alias/target/payload"
test -L "$TMP/allowed-alias"

# A symlink sentinel never authorizes deletion of its external payload.
mkdir -p "$TMP/ver-o-preco-sentinel/workspace" "$TMP/ver-o-preco-sentinel/external"
printf 'protected\n' >"$TMP/ver-o-preco-sentinel/external/payload"
ln -s "$TMP/ver-o-preco-sentinel/external/payload" "$TMP/ver-o-preco-sentinel/workspace/.e2e-workspace-owned"
E2E_WORKSPACE="$TMP/ver-o-preco-sentinel/workspace" bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1
test -f "$TMP/ver-o-preco-sentinel/external/payload"
test -L "$TMP/ver-o-preco-sentinel/workspace/.e2e-workspace-owned"

# Layout, local endpoint, apikey header and successful 2xx readiness.
FRESH_PARENT="$TMP/ver-o-preco-fresh"
FRESH_WORKSPACE="$FRESH_PARENT/workspace"
test ! -e "$FRESH_PARENT"
FAKE_HTTP_CODE=204 E2E_WORKSPACE="$FRESH_WORKSPACE" run_setup >"$TMP/fresh-parent" 2>&1 ||
  { cat "$TMP/fresh-parent" >&2; exit 1; }
test -s "$FRESH_WORKSPACE/supabase/config.toml"
E2E_WORKSPACE="$FRESH_WORKSPACE" bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1
test ! -e "$FRESH_WORKSPACE"

E2E_PHASE_TIMINGS=1 FAKE_HTTP_CODE=204 run_setup >"$TMP/success" 2>&1 || { cat "$TMP/success" >&2; exit 1; }
for phase_name in runtime_checks stale_cleanup workspace_prepare stack_start initial_readiness local_reset post_reset_readiness; do
  grep -Eq "^e2e_provision phase=$phase_name duration_s=[0-9]+ exit_code=0$" "$TMP/success"
done
test -f "$TEST_WORKSPACE/supabase/config.toml"
grep -Fqx 'project_id = "ver-o-preco-e2e"' "$TEST_WORKSPACE/supabase/config.toml"
grep -Fq 'stop --project-id ver-o-preco-e2e --no-backup --yes' "$FAKE_SUPABASE_LOG"
test -s "$TEST_WORKSPACE/supabase/seed.sql"
test -n "$(find "$TEST_WORKSPACE/supabase/migrations" -name '*.sql' -print -quit)"
test -s "$TEST_WORKSPACE/supabase/migrations/0018_public_table_privileges.sql"
test ! -e "$TEST_WORKSPACE/supabase/migrations/0000_e2e_default_privileges.sql"
grep -q 'apikey: sb_publishable_fake-key' "$FAKE_CURL_LOG"
! grep -Eq 'sb_(publishable|secret)_|Bearer|eyJabc' "$TMP/success"
# Issue #119: the seed password is generated per run, never a literal.
# The workspace seed has the placeholder substituted with the generated
# password, the password file exists with mode 600, and no versioned file
# keeps the old literal. Two consecutive setups must generate different
# passwords (forced generation: an operator override would be constant).
E2E_PASSWORD= FAKE_HTTP_CODE=204 run_setup >/dev/null 2>&1
first_password="$(cat "$TEST_WORKSPACE/e2e-password")"
E2E_PASSWORD= FAKE_HTTP_CODE=204 run_setup >/dev/null 2>&1
second_password="$(cat "$TEST_WORKSPACE/e2e-password")"
test -n "$first_password"
test -n "$second_password"
test "$first_password" != "$second_password"
perm="$(stat -c %a "$TEST_WORKSPACE/e2e-password" 2>/dev/null || stat -f %Lp "$TEST_WORKSPACE/e2e-password")"
test "$perm" = "600"
case "$second_password" in *[!A-Za-z0-9]*|'') exit 1 ;; esac
test "${#second_password}" -ge 32
grep -Fq "crypt('$second_password'" "$TEST_WORKSPACE/supabase/seed.sql"
! grep -Fq '__E2E_PASSWORD__' "$TEST_WORKSPACE/supabase/seed.sql"
! grep -Fq 'e2e-only-password' "$TEST_WORKSPACE/supabase/seed.sql"
! grep -Fq 'e2e-only-password' "$ROOT/scripts/e2e/seed.sql"
! grep -rFq --include='*.ts' 'e2e-only-password' "$ROOT/e2e"
# Issue #144: the redundant ALTER was removed from 0007_chat.sql; the
# workspace copy is verbatim, so it must not contain the statement.
! grep -Fqx 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;' \
  "$TEST_WORKSPACE/supabase/migrations/0007_chat.sql"

# Issue #144: no migration copy is stripped anymore and the skip variable
# is gone. The workspace copy must be identical to the versioned migration.
CI_WORKSPACE="$TMP/ver-o-preco-ci/workspace"
FAKE_HTTP_CODE=204 E2E_WORKSPACE="$CI_WORKSPACE" \
  run_setup >"$TMP/ci-copy" 2>&1 || { cat "$TMP/ci-copy" >&2; exit 1; }
! grep -Fqx 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;' \
  "$CI_WORKSPACE/supabase/migrations/0007_chat.sql"
! grep -Fqx 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;' \
  "$ROOT/migrations/0007_chat.sql"
! grep -Fq 'E2E_SUPABASE_SKIP_REALTIME_RLS_ENABLE' "$ROOT/.github/workflows/ci.yml"
diff -q "$ROOT/migrations/0007_chat.sql" "$CI_WORKSPACE/supabase/migrations/0007_chat.sql"
E2E_WORKSPACE="$CI_WORKSPACE" bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1

# Only an opted-in, fresh GitHub-hosted Linux job can skip the reset.
export FAKE_MIGRATION_VERSIONS
FAKE_MIGRATION_VERSIONS="$(printf '%s\n' "$ROOT"/migrations/*.sql | sed -E 's#^.*/([0-9]+)_.*#\1#')"
run_ci_setup() {
  GITHUB_ACTIONS=true RUNNER_ENVIRONMENT="${RUNNER_ENVIRONMENT:-github-hosted}" RUNNER_OS=Linux \
    E2E_SINGLE_INIT=1 run_setup
}
E2E_WORKSPACE="$TMP/ver-o-preco-single/workspace" run_ci_setup >"$TMP/single" 2>&1
grep -q 'phase=verify_single_initialization .*exit_code=0' "$TMP/single"
! grep -q 'phase=local_reset ' "$TMP/single"
E2E_WORKSPACE="$TMP/ver-o-preco-single/workspace" run_ci_setup >"$TMP/reused" 2>&1
grep -q 'phase=local_reset .*exit_code=0' "$TMP/reused"

for resource in ps volume network; do
  FAKE_DOCKER_INVENTORY="$resource" E2E_WORKSPACE="$TMP/ver-o-preco-$resource/workspace" \
    run_ci_setup >"$TMP/inventory" 2>&1
  grep -q 'phase=local_reset .*exit_code=0' "$TMP/inventory"
done
FAKE_DOCKER_INVENTORY_ERROR=volume E2E_WORKSPACE="$TMP/ver-o-preco-inventory-error/workspace" \
  run_ci_setup >"$TMP/inventory-error" 2>&1
grep -q 'phase=local_reset .*exit_code=0' "$TMP/inventory-error"
RUNNER_ENVIRONMENT=self-hosted E2E_WORKSPACE="$TMP/ver-o-preco-self-hosted/workspace" \
  run_ci_setup >"$TMP/self-hosted" 2>&1
grep -q 'phase=local_reset .*exit_code=0' "$TMP/self-hosted"

for failure in migrations seed; do
  case "$failure" in
    migrations) export FAKE_MIGRATIONS_MISSING=1 ;;
    seed) export FAKE_SEED_STATUS=1 ;;
  esac
  if E2E_WORKSPACE="$TMP/ver-o-preco-invalid-$failure/workspace" run_ci_setup >"$TMP/invalid" 2>&1; then exit 1; fi
  unset FAKE_MIGRATIONS_MISSING FAKE_SEED_STATUS
  grep -q 'phase=verify_single_initialization .*exit_code=1' "$TMP/invalid"
  ! grep -q 'phase=local_reset ' "$TMP/invalid"
done

# 3xx, 4xx and 5xx are rejected; retry reaches a later 2xx.
for code in 302 401 500; do
  printf '%s\n' "$code" >"$TMP/codes"
  if FAKE_HTTP_CODES_FILE="$TMP/codes" run_setup >/dev/null 2>&1; then exit 1; fi
done
printf '%s\n%s\n' 503 200 >"$TMP/codes"
FAKE_HTTP_CODES_FILE="$TMP/codes" run_setup >/dev/null 2>&1

 # Reset restarts the API: isolate this scenario and prove setup performs the
 # post-reset readiness sequence (503 followed by 200).
 : >"$FAKE_CURL_LOG"
 printf '%s\n' 200 >"$TMP/codes"
 FAKE_HTTP_CODES_FILE="$TMP/codes" E2E_READINESS_TIMEOUT=10 run_setup >"$TMP/reset" 2>&1 ||
   { cat "$TMP/reset" >&2; exit 1; }
test "$(grep -c 'http_code=' "$FAKE_CURL_LOG")" -eq 2
 sed -n '1p' "$FAKE_CURL_LOG" | grep -q 'http_code=503'
 sed -n '2p' "$FAKE_CURL_LOG" | grep -q 'http_code=200'

# Timeout/diagnostic failure and exact start exit code.
printf '%s\n' 503 >"$TMP/codes"
if FAKE_HTTP_CODES_FILE="$TMP/codes" E2E_READINESS_TIMEOUT=1 run_setup >"$TMP/timeout" 2>&1; then exit 1; fi
status=0
E2E_PHASE_TIMINGS=1 FAKE_START_STATUS=37 run_setup >"$TMP/fail" 2>&1 || status=$?
test "$status" -eq 37
grep -Eq '^e2e_provision phase=stack_start duration_s=[0-9]+ exit_code=37$' "$TMP/fail"
! grep -q '^e2e_provision phase=local_reset ' "$TMP/fail"
assert_no_temp_files
! grep -Eq 'sb_(publishable|secret)_|Bearer|eyJabc' "$TMP/fail"

# Remote guard and valid/invalid local URL spellings.
for host in http://127.0.0.1:54321 http://localhost:54321 'http://[::1]:54321'; do
  printf '200\n' >"$TMP/codes"
  FAKE_API_URL="$host" FAKE_HTTP_CODES_FILE="$TMP/codes" run_setup >/dev/null 2>&1
done
for host in https://example.supabase.co http://localhost.invalid:54321 http://127.0.0.1:nope; do
  : >"$FAKE_CURL_LOG"
  if FAKE_API_URL="$host" run_setup >/dev/null 2>&1; then exit 1; fi
  test ! -s "$FAKE_CURL_LOG"
done

# An explicit local DOCKER_HOST is respected and forwarded to the Supabase CLI.
RUNTIME_WORKSPACE="$TMP/ver-o-preco-runtime/workspace"
: >"$FAKE_DOCKER_LOG"
DOCKER_HOST="unix://$TMP/fake-docker.sock" FAKE_HTTP_CODE=204 E2E_WORKSPACE="$RUNTIME_WORKSPACE" \
  run_setup >"$TMP/runtime" 2>&1 || { cat "$TMP/runtime" >&2; exit 1; }
grep -Fxq "DOCKER_HOST=unix://$TMP/fake-docker.sock" "$FAKE_DOCKER_LOG"
DOCKER_HOST="unix://$TMP/fake-docker.sock" E2E_WORKSPACE="$RUNTIME_WORKSPACE" \
  bash "$ROOT/scripts/e2e/supabase.sh" stop >/dev/null 2>&1
unset DOCKER_HOST

# A remote DOCKER_HOST is never used for local E2E provisioning.
REMOTE_WORKSPACE="$TMP/ver-o-preco-remote/workspace"
if DOCKER_HOST="tcp://example.test:2375" E2E_WORKSPACE="$REMOTE_WORKSPACE" \
  run_setup >"$TMP/remote" 2>&1; then exit 1; fi
grep -q 'DOCKER_HOST não-local recusado' "$TMP/remote"
test ! -e "$REMOTE_WORKSPACE"
unset DOCKER_HOST

# Without DOCKER_HOST, Kiri's documented default socket is detected. Test the
# resolver directly so the fixture does not depend on the host's HOME.
KIRI_HOME="$TMP/kiri-home"
mkdir -p "$KIRI_HOME/.kiri/run"
kiri_socket="$KIRI_HOME/.kiri/run/docker.sock"
# macOS caps Unix socket paths at ~104 bytes; bind with a short relative name
# so the absolute temp path still fits after the kernel resolves it.
(
  cd "$KIRI_HOME/.kiri/run"
  exec node -e 'require("net").createServer().listen("docker.sock")'
) &
kiri_socket_pid=$!
attempt=0
while [ ! -S "$kiri_socket" ] && [ "$attempt" -lt 50 ]; do
  sleep 0.1
  attempt=$((attempt + 1))
done
test -S "$kiri_socket"
: >"$FAKE_DOCKER_LOG"
(
  export HOME="$KIRI_HOME"
  unset DOCKER_HOST
  # shellcheck source=scripts/e2e/docker-runtime.sh
  . "$ROOT/scripts/e2e/docker-runtime.sh"
  e2e_ensure_docker_runtime
)
grep -Fxq "DOCKER_HOST=unix://$kiri_socket" "$FAKE_DOCKER_LOG"
kill "$kiri_socket_pid" 2>/dev/null || true
wait "$kiri_socket_pid" 2>/dev/null || true

# No reachable runtime fails early with instructions instead of a raw error.
NO_RUNTIME_HOME="$TMP/no-runtime-home"
mkdir -p "$NO_RUNTIME_HOME"
if (
  export HOME="$NO_RUNTIME_HOME"
  unset DOCKER_HOST
  # shellcheck source=scripts/e2e/docker-runtime.sh
  . "$ROOT/scripts/e2e/docker-runtime.sh"
  FAKE_DOCKER_INFO_STATUS=1 e2e_ensure_docker_runtime
) >"$TMP/no-runtime" 2>&1; then
  exit 1
fi
grep -q 'Nenhum runtime Docker-compatible acessível' "$TMP/no-runtime"
grep -q 'Kiri' "$TMP/no-runtime"
unset FAKE_DOCKER_INFO_STATUS

# Remote DOCKER_HOST blocks remote contact during teardown, but owned local
# workspaces are still removed.
STOP_WORKSPACE="$TMP/ver-o-preco-stop/workspace"
mkdir -p "$STOP_WORKSPACE"
touch "$STOP_WORKSPACE/.e2e-workspace-owned"
printf 'payload\n' >"$STOP_WORKSPACE/payload"
DOCKER_HOST="tcp://example.test:2375" E2E_WORKSPACE="$STOP_WORKSPACE" \
  bash "$ROOT/scripts/e2e/supabase.sh" stop >"$TMP/stop-remote" 2>&1
grep -q 'DOCKER_HOST não-local recusado' "$TMP/stop-remote"
test ! -e "$STOP_WORKSPACE"
unset DOCKER_HOST

test "$(cat "$TMP/preexisting/marker")" = "preserve-me"
test ! -e "$TEST_WORKSPACE/.status.env"

# The CI status handoff must own a unique file. Exercise that contract instead
# of reproducing the workflow's implementation with a production regex.
RUNNER_TEMP="$TMP/runner-temp"
mkdir -p "$RUNNER_TEMP"
printf 'third-party\n' >"$RUNNER_TEMP/ver-o-preco-supabase-status.env"
cat >"$TMP/status-contract.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
status_file="$(mktemp "$RUNNER_TEMP/ver-o-preco-supabase-status.XXXXXX")"
trap 'rm -f -- "$status_file"' EXIT INT TERM
printf '%s\n' 'export API_URL="http://127.0.0.1:54321"' \
  'export ANON_KEY="publishable-only"' \
  'export SERVICE_ROLE_KEY="must-not-be-exported"' >"$status_file"
api_url="$(sed -n 's/^export //; s/^API_URL=//p' "$status_file" | tr -d '"' | head -n1)"
anon_key="$(sed -n 's/^export //; s/^ANON_KEY=//p' "$status_file" | tr -d '"' | head -n1)"
test "$api_url" = "http://127.0.0.1:54321"
test "$anon_key" = "publishable-only"
test -z "${service_role_key:-}"
test -f "$status_file"
EOF
chmod +x "$TMP/status-contract.sh"
RUNNER_TEMP="$RUNNER_TEMP" bash "$TMP/status-contract.sh"
test "$(cat "$RUNNER_TEMP/ver-o-preco-supabase-status.env")" = "third-party"
test -z "$(find "$RUNNER_TEMP" -maxdepth 1 -name 'ver-o-preco-supabase-status.??????' -print -quit)"
grep -Fq 'mktemp "$RUNNER_TEMP/ver-o-preco-supabase-status.XXXXXX"' "$ROOT/.github/workflows/ci.yml"
! grep -Fq 'status_file="$RUNNER_TEMP/supabase-status.env"' "$ROOT/.github/workflows/ci.yml"
! grep -Fq 'rm -f "$status_file"' "$ROOT/.github/workflows/ci.yml"
! grep -Fq 'SERVICE_ROLE_KEY' "$ROOT/.github/workflows/ci.yml"
grep -Fq 's/^export //; s/^API_URL=' "$ROOT/.github/workflows/ci.yml"
grep -Fq 's/^export //; s/^ANON_KEY=' "$ROOT/.github/workflows/ci.yml"

# The failure path above exercises the real redaction implementation and keeps safe diagnostics.
grep -q 'Publishable | \[REDACTED\]' "$TMP/fail"
grep -q 'diagnostic: container did not start' "$TMP/fail"
! grep -Eq 'sb_(publishable|secret)_|Bearer|eyJabc' "$TMP/fail"

# SIGTERM during startup still runs the EXIT cleanup trap.
(
  mkdir -p "$TMP/ver-o-preco-signal"
  barrier="$TMP/signal-start"
  FAKE_START_BARRIER="$barrier" E2E_WORKSPACE="$TMP/ver-o-preco-signal/workspace" \
    bash "$ROOT/scripts/e2e/supabase.sh" setup >"$TMP/signal" 2>&1 &
  setup_pid=$!
  trap 'touch "$barrier.release"; kill "$setup_pid" 2>/dev/null || true; wait "$setup_pid" 2>/dev/null || true' EXIT
  for ((attempt=0; attempt<200; attempt++)); do
    [ ! -e "$barrier.ready" ] || break
    sleep 0.1
  done
  if [ ! -e "$barrier.ready" ]; then
    printf 'Fake Supabase CLI never reached the startup barrier.\n' >&2
    exit 1
  fi
  kill -TERM "$setup_pid"
  # Bash handles SIGTERM after the foreground CLI returns.
  touch "$barrier.release"
  signal_status=0
  wait "$setup_pid" || signal_status=$?
  trap - EXIT
  test "$signal_status" -eq 143
  assert_no_temp_files
)

# Every supported diagnostic credential form is redacted, while surrounding
# non-sensitive context remains available.
cat >"$TMP/redaction-input" <<'EOF'
 Publishable | sb_publishable_real
Publishable: sb_publishable_colon
 Secret | sb_secret_real
Secret: sb_secret_colon
Access Key | access-real
Secret Key | secret-real
Access Key: access-colon
Secret Key: secret-colon
Authorization: Bearer bearer-real
JWT eyJheader.payload.signature
ANON_KEY=anon-real
SERVICE_ROLE_KEY: service-real
TOKEN=token-real PASSWORD=password-real
postgresql://dbuser:dbpass@localhost:5432/app
https://httpuser:httppass@example.test/path
diagnostic: keep this context
EOF
bash "$ROOT/scripts/e2e/supabase.sh" </dev/null >/dev/null 2>&1 || true
redacted="$(bash "$ROOT/scripts/e2e/supabase.sh" redact <"$TMP/redaction-input")"
 for secret in sb_publishable_real sb_publishable_colon sb_secret_real sb_secret_colon access-real secret-real access-colon secret-colon \
  bearer-real eyJheader.payload.signature anon-real service-real token-real password-real dbpass httppass; do
  ! grep -Fq "$secret" <<<"$redacted"
done
grep -q 'diagnostic: keep this context' <<<"$redacted"
bash "$ROOT/scripts/e2e/start-web-server.test.sh"
echo "supabase.sh harness: ok"
