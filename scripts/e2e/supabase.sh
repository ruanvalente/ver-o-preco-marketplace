#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/e2e/docker-runtime.sh
. "$ROOT/scripts/e2e/docker-runtime.sh"
WORKSPACE="${E2E_WORKSPACE:-${ROOT}/.e2e/supabase}"
PROJECT_ID="ver-o-preco-e2e"
RUN_ID="${E2E_RUN_ID:-local}"
WORKER_ID="${E2E_WORKER_ID:-0}"
READINESS_TIMEOUT="${E2E_READINESS_TIMEOUT:-120}"
SENTINEL=".e2e-workspace-owned"
CANONICAL_WORKSPACE=""
export E2E_NAMESPACE="e2e_${RUN_ID}_${WORKER_ID}"
STATUS_FILE=""
START_LOG=""
TEMP_FILES=()
cleanup_running=0
register_temp_file() {
  TEMP_FILES+=("$1")
}
cleanup_temp_files() {
  [ "$cleanup_running" -eq 0 ] || return 0
  cleanup_running=1
  local file
  for file in "${TEMP_FILES[@]-}"; do
    [ -z "$file" ] || rm -f -- "$file"
  done
}
trap cleanup_temp_files EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

require_command() { command -v "$1" >/dev/null || { echo "Missing required command: $1" >&2; exit 1; }; }
is_local_url() {
  [[ "$1" =~ ^http://(127\.0\.0\.1|localhost|\[::1\]):[0-9]+$ ]]
}
wait_for_local_supabase() {
  local env_file api_url="" anon_key="" http_code="" deadline=$((SECONDS + READINESS_TIMEOUT))
  env_file="$(mktemp "${TMPDIR:-/tmp}/ver-o-preco-supabase-status.XXXXXX")"
  register_temp_file "$env_file"
  while (( SECONDS < deadline )); do
    if (cd "$WORKSPACE" && supabase status -o env >"$env_file" 2>/dev/null); then
      api_url="$(sed -n 's/^export //; s/^API_URL=//p' "$env_file" | head -n1 | tr -d '"' || true)"
      anon_key="$(sed -n 's/^export //; s/^ANON_KEY=//p' "$env_file" | head -n1 | tr -d '"' || true)"
      # The status output contains credentials. Do not retain it between
      # attempts (or after extracting the values used for readiness).
      rm -f -- "$env_file"
      if [ -n "$api_url" ] && [ -n "$anon_key" ] && is_local_url "$api_url"; then
        http_code="$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 2 \
          -H "apikey: ${anon_key}" "$api_url/rest/v1/" 2>/dev/null || true)"
        if [[ "$http_code" =~ ^2[0-9][0-9]$ ]]; then
          return 0
        fi
      fi
    fi
    sleep 2
  done
  echo "Supabase local não ficou pronto em 120s; verifique o runtime Docker/Kiri." >&2
  exit 1
}
redact_diagnostics() {
  sed -E \
    -e 's#(postgresql|postgres)://([^:/@[:space:]]+):([^@[:space:]]+)@#\1://\2:[REDACTED]@#gI' \
    -e 's#(https?://)([^:/@[:space:]]+):([^@[:space:]]+)@#\1\2:[REDACTED]@#gI' \
    -e 's/(sb_(publishable|secret)_[A-Za-z0-9._-]+)/[REDACTED]/gI' \
    -e 's/(Bearer[[:space:]]+)[A-Za-z0-9._~+\/=-]+/\1[REDACTED]/gI' \
    -e 's/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/[REDACTED]/g' \
     -e 's/((Publishable|Secret|Access[[:space:]]+Key|Secret[[:space:]]+Key)[[:space:]]*\|[[:space:]]*)[^|[:space:]]+/\1[REDACTED]/gI' \
     -e 's/^((Publishable|Secret)[[:space:]]*:[[:space:]]*)[^[:space:]]+/\1[REDACTED]/gI' \
     -e 's/((Access[[:space:]]+Key|Secret[[:space:]]+Key)[[:space:]]*:[[:space:]]*)[^[:space:]]+/\1[REDACTED]/gI' \
    -e 's/([|[:space:]]+(Publishable|Secret|ANON_KEY|SERVICE_ROLE_KEY)[[:space:]]*[|:=][[:space:]]*)[^|[:space:]]+/\1[REDACTED]/gI' \
    -e 's/((KEY|TOKEN|PASSWORD|SECRET)[[:space:]]*[:=][[:space:]]*).*/\1[REDACTED]/Ig'
}
workspace_is_allowed() {
  local temp_root="${TMPDIR:-/tmp}"
  local canonical_root canonical_temp
  canonical_root="$(node -e 'console.log(require("fs").realpathSync.native(process.argv[1]))' "$ROOT")" || return 1
  canonical_temp="$(node -e 'console.log(require("fs").realpathSync.native(process.argv[1]))' "$temp_root")" || return 1
  CANONICAL_WORKSPACE="$(
    node -e '
      const fs = require("fs"), path = require("path");
      let candidate = path.resolve(process.argv[1]);
      const missing = [];
      while (true) {
        try {
          console.log(path.join(fs.realpathSync.native(candidate), ...missing.reverse()));
          break;
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          const parent = path.dirname(candidate);
          if (parent === candidate) throw error;
          missing.push(path.basename(candidate));
          candidate = parent;
        }
      }
    ' "$WORKSPACE"
  )" || return 1
  [[ "$CANONICAL_WORKSPACE" != "$canonical_root" &&
    "$CANONICAL_WORKSPACE" != "$HOME" &&
    "$CANONICAL_WORKSPACE" != "/" ]] || return 1
  [[ "$CANONICAL_WORKSPACE" == "$canonical_root/.e2e/supabase" ||
    "$CANONICAL_WORKSPACE" == "$canonical_temp"/ver-o-preco-*/* ]]
}
remove_owned_workspace() {
  [ ! -e "$WORKSPACE" ] && return 0
  workspace_is_allowed || { echo "Workspace E2E fora das raízes permitidas." >&2; return 1; }
  WORKSPACE="$CANONICAL_WORKSPACE"
  [ -f "$WORKSPACE/$SENTINEL" ] && [ ! -L "$WORKSPACE/$SENTINEL" ] || {
    echo "Workspace E2E existente sem sentinel de propriedade; recusando remoção." >&2
    return 1
  }
  rm -rf -- "$WORKSPACE"
}
# Remove containers/volumes left by an interrupted or previous run. Kiri (and
# some Docker-compatible engines) cannot restart exited Supabase containers, so
# `supabase start` would otherwise fail with "container is not running: exited".
# The first stop halts a running stack; a second removes the now-exited
# containers, which the CLI only reaps on that later invocation.
remove_stale_project_containers() {
  supabase stop --project-id "$PROJECT_ID" --no-backup --yes >/dev/null 2>&1 || true
  supabase stop --project-id "$PROJECT_ID" --no-backup --yes >/dev/null 2>&1 || true
}
prepare_ci_migration_copy() {
  [[ "${E2E_SUPABASE_SKIP_REALTIME_RLS_ENABLE:-0}" == "1" ]] || return 0

  local migration_file="$WORKSPACE/supabase/migrations/0007_chat.sql"
  local statement="ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;"
  local occurrences filtered_file

  [ -f "$migration_file" ] || {
    echo "Migration 0007_chat.sql ausente na cópia E2E." >&2
    return 1
  }
  occurrences="$(grep -Fxc "$statement" "$migration_file" || true)"
  [[ "$occurrences" == "1" ]] || {
    echo "Esperava exatamente uma instrução RLS gerenciada na cópia E2E; encontrei $occurrences." >&2
    return 1
  }

  filtered_file="$(mktemp "${TMPDIR:-/tmp}/ver-o-preco-migration.XXXXXX")"
  register_temp_file "$filtered_file"
  awk -v statement="$statement" '$0 != statement' "$migration_file" >"$filtered_file"
  cat "$filtered_file" >"$migration_file"
  rm -f -- "$filtered_file"
  echo "Omitindo ativação redundante de RLS na cópia temporária da migration 0007_chat.sql."
}

case "${1:-}" in
  redact)
    redact_diagnostics
    ;;
  setup)
    require_command supabase
    require_command curl
    e2e_ensure_docker_runtime
    if [ -n "${NEXT_PUBLIC_SUPABASE_URL:-}" ] && ! is_local_url "$NEXT_PUBLIC_SUPABASE_URL"; then echo "Recusando endpoint Supabase não-local." >&2; exit 1; fi
    if [ -n "${SUPABASE_URL:-}" ] && ! is_local_url "$SUPABASE_URL"; then echo "Recusando endpoint Supabase não-local." >&2; exit 1; fi
    case "$RUN_ID" in *[!A-Za-z0-9.-]*) echo "E2E_RUN_ID inválido." >&2; exit 1 ;; esac
    case "$WORKER_ID" in *[!A-Za-z0-9.-]*) echo "E2E_WORKER_ID inválido." >&2; exit 1 ;; esac
    remove_stale_project_containers
    remove_owned_workspace
    workspace_is_allowed || { echo "Workspace E2E fora das raízes permitidas." >&2; exit 1; }
    WORKSPACE="$CANONICAL_WORKSPACE"
    mkdir -p "$WORKSPACE/supabase/migrations"
    : >"$WORKSPACE/$SENTINEL"
    cp "$ROOT"/migrations/*.sql "$WORKSPACE/supabase/migrations/"
    # Local default privileges for the public schema are narrower than the
    # hosted project defaults that the versioned migrations rely on. Apply the
    # hosted defaults in the disposable workspace before migrations create
    # tables; the repository migrations and any remote project stay untouched.
    cp "$ROOT/scripts/e2e/local-default-privileges.sql" \
      "$WORKSPACE/supabase/migrations/0000_e2e_default_privileges.sql"
    prepare_ci_migration_copy
    sed "s/__E2E_NAMESPACE__/${E2E_NAMESPACE}/g" "$ROOT/scripts/e2e/seed.sql" > "$WORKSPACE/supabase/seed.sql"
    cat > "$WORKSPACE/supabase/config.toml" <<EOF
project_id = "$PROJECT_ID"
[db]
port = 54322
[api]
port = 54321
[studio]
port = 54323
[auth]
enabled = true
EOF
    test -s "$WORKSPACE/supabase/config.toml" || { echo "Supabase config ausente." >&2; exit 1; }
    compgen -G "$WORKSPACE/supabase/migrations/*.sql" >/dev/null || { echo "Nenhuma migration E2E copiada." >&2; exit 1; }
    test -s "$WORKSPACE/supabase/seed.sql" || { echo "Seed E2E ausente." >&2; exit 1; }
    START_LOG="$(mktemp "${TMPDIR:-/tmp}/ver-o-preco-supabase-start.XXXXXX")"
    register_temp_file "$START_LOG"
    if (cd "$WORKSPACE" && supabase start >"$START_LOG" 2>&1); then
      :
    else
      start_status=$?
      # The CLI prints local keys in its success summary. On failure retain
      # diagnostics, but never echo credentials/tokens into CI logs.
      redact_diagnostics <"$START_LOG" >&2
      exit "$start_status"
    fi
    # The successful start summary can contain local keys too.
    rm -f -- "$START_LOG"
    wait_for_local_supabase
    (cd "$WORKSPACE" && supabase db reset --yes)
    wait_for_local_supabase
    ;;
  stop)
    require_command supabase
    if [ -d "$WORKSPACE" ]; then
      workspace_is_allowed || { echo "Workspace E2E fora das raízes permitidas." >&2; exit 1; }
      WORKSPACE="$CANONICAL_WORKSPACE"
      if [ -f "$CANONICAL_WORKSPACE/$SENTINEL" ] &&
        [ ! -L "$CANONICAL_WORKSPACE/$SENTINEL" ]; then
        if e2e_resolve_docker_runtime; then
          remove_stale_project_containers
        else
          echo "Runtime Docker não resolvido; containers do workspace não foram parados." >&2
        fi
        rm -rf -- "$CANONICAL_WORKSPACE"
      else
        echo "Workspace E2E sem sentinel; preservado." >&2
      fi
    fi
    exit 0
    ;;
  *)
    echo "Usage: $0 {setup|stop}" >&2
    exit 2
    ;;
esac
