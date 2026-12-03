#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SUPABASE_SCRIPT="$ROOT/scripts/e2e/supabase.sh"
# shellcheck source=scripts/e2e/docker-runtime.sh
. "$ROOT/scripts/e2e/docker-runtime.sh"
managed=0

cleanup() {
  if [ "$managed" -eq 1 ]; then
    bash "$SUPABASE_SCRIPT" stop
  fi
}
trap cleanup EXIT INT TERM

if [ "${E2E_SUPABASE_EXTERNAL:-0}" = "1" ]; then
  case "${NEXT_PUBLIC_SUPABASE_URL:-}" in
    http://127.0.0.1:*|http://localhost:*|http://\[::1\]:*) ;;
    *) echo "E2E_SUPABASE_EXTERNAL=1 exige NEXT_PUBLIC_SUPABASE_URL local." >&2; exit 1 ;;
  esac
  [ -n "${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}" ] ||
    { echo "E2E_SUPABASE_EXTERNAL=1 exige NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY." >&2; exit 1; }
else
  e2e_ensure_docker_runtime
  bash "$SUPABASE_SCRIPT" setup
  managed=1
  status_file="$(mktemp "${TMPDIR:-/tmp}/ver-o-preco-e2e-status.XXXXXX")"
  trap 'rm -f -- "$status_file"; cleanup' EXIT INT TERM
  (cd "$ROOT" && supabase status -o env --workdir .e2e/supabase >"$status_file")
  api_url="$(sed -n 's/^export //; s/^API_URL=//p' "$status_file" | tr -d '"' | head -n1)"
  anon_key="$(sed -n 's/^export //; s/^ANON_KEY=//p' "$status_file" | tr -d '"' | head -n1)"
  rm -f -- "$status_file"
  case "$api_url" in
    http://127.0.0.1:*|http://localhost:*|http://\[::1\]:*) ;;
    *) echo "Supabase E2E retornou endpoint não-local." >&2; exit 1 ;;
  esac
  [ -n "$anon_key" ] || { echo "Supabase E2E não retornou chave publishable." >&2; exit 1; }
  export NEXT_PUBLIC_SUPABASE_URL="$api_url"
  export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$anon_key"
fi

cd "$ROOT"
# Do not exec: replacing this shell would skip the EXIT trap and leak the
# ephemeral Supabase stack/workspace. Let the trap tear it down after the run.
bunx playwright test
