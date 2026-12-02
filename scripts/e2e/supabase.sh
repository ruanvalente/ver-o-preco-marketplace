#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${ROOT}/.e2e/supabase"
RUN_ID="${E2E_RUN_ID:-local}"
WORKER_ID="${E2E_WORKER_ID:-0}"
export E2E_NAMESPACE="e2e_${RUN_ID}_${WORKER_ID}"

require_command() { command -v "$1" >/dev/null || { echo "Missing required command: $1" >&2; exit 1; }; }
is_local_url() { case "$1" in http://127.0.0.1:*|http://localhost:*|http://[::1]:*) return 0 ;; *) return 1 ;; esac; }
wait_for_local_supabase() {
  local env_file="$WORKSPACE/.status.env" api_url="" deadline=$((SECONDS + 120))
  while (( SECONDS < deadline )); do
    if (cd "$WORKSPACE" && supabase status -o env >"$env_file" 2>/dev/null); then
      api_url="$(sed -n 's/^export //; s/^API_URL=//p' "$env_file" | head -n1 | tr -d '"' || true)"
      if [ -n "$api_url" ] && is_local_url "$api_url" && curl --silent --fail --max-time 2 "$api_url/rest/v1/" >/dev/null 2>&1; then
        rm -f "$env_file"; return 0
      fi
    fi
    sleep 2
  done
  echo "Supabase local não ficou pronto em 120s; verifique o runtime Docker/Kiri." >&2
  exit 1
}

case "${1:-}" in
  setup)
    require_command supabase
    require_command curl
    if [ -n "${NEXT_PUBLIC_SUPABASE_URL:-}" ] && ! is_local_url "$NEXT_PUBLIC_SUPABASE_URL"; then echo "Recusando endpoint Supabase não-local." >&2; exit 1; fi
    if [ -n "${SUPABASE_URL:-}" ] && ! is_local_url "$SUPABASE_URL"; then echo "Recusando endpoint Supabase não-local." >&2; exit 1; fi
    case "$RUN_ID" in *[!A-Za-z0-9.-]*) echo "E2E_RUN_ID inválido." >&2; exit 1 ;; esac
    case "$WORKER_ID" in *[!A-Za-z0-9.-]*) echo "E2E_WORKER_ID inválido." >&2; exit 1 ;; esac
    rm -rf "$WORKSPACE"
    mkdir -p "$WORKSPACE/supabase/migrations"
    cp "$ROOT"/migrations/*.sql "$WORKSPACE/supabase/migrations/"
    sed "s/__E2E_NAMESPACE__/${E2E_NAMESPACE}/g" "$ROOT/scripts/e2e/seed.sql" > "$WORKSPACE/supabase/seed.sql"
    cat > "$WORKSPACE/config.toml" <<'EOF'
project_id = "ver-o-preco-e2e"
[db]
port = 54322
[api]
port = 54321
[studio]
port = 54323
[auth]
enabled = true
EOF
    (cd "$WORKSPACE" && supabase start)
    wait_for_local_supabase
    (cd "$WORKSPACE" && supabase db reset --local --yes)
    ;;
  stop)
    require_command supabase
    [ -d "$WORKSPACE" ] && (cd "$WORKSPACE" && supabase stop --no-backup) || true
    rm -rf "$WORKSPACE"
    ;;
  *)
    echo "Usage: $0 {setup|stop}" >&2
    exit 2
    ;;
esac
