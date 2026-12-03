#!/usr/bin/env bash
# Resolve a local Docker-compatible runtime for the E2E harness.
#
# Kiri is the documented macOS runtime. Its default socket is
# "$HOME/.kiri/run/docker.sock" (confirmed by `kiri setup --help` and the Kiri
# daemon log). The official Supabase CLI does not read Docker contexts, so it
# otherwise falls back to Docker Desktop's "$HOME/.docker/run/docker.sock".
#
# Resolution order:
#   1. Respect an explicitly configured DOCKER_HOST, but only if it is local.
#   2. Otherwise, use Kiri's default socket when it exists.
#   3. Otherwise, keep the Docker default behavior.
#
# A remote DOCKER_HOST is rejected: this harness is local/CI-only and must not
# provision containers on a remote host.

e2e_is_local_docker_host() {
  case "$1" in
    unix:///* | npipe:////./pipe/*) return 0 ;;
    tcp://127.0.0.1:* | tcp://localhost:* | 'tcp://[::1]:'*) return 0 ;;
    *) return 1 ;;
  esac
}

e2e_resolve_docker_runtime() {
  local kiri_socket="$HOME/.kiri/run/docker.sock"

  if [ -n "${DOCKER_HOST:-}" ]; then
    if ! e2e_is_local_docker_host "$DOCKER_HOST"; then
      echo "DOCKER_HOST não-local recusado no E2E." >&2
      echo "Use um socket local (ex.: unix://$kiri_socket)." >&2
      return 1
    fi
    return 0
  fi

  if [ -S "$kiri_socket" ]; then
    export DOCKER_HOST="unix://$kiri_socket"
  fi
}

e2e_docker_daemon_reachable() {
  command -v docker >/dev/null 2>&1 || return 1
  docker info >/dev/null 2>&1
}

e2e_ensure_docker_runtime() {
  e2e_resolve_docker_runtime || return 1

  if e2e_docker_daemon_reachable; then
    return 0
  fi

  local endpoint="socket padrão do Docker"
  if [ -n "${DOCKER_HOST:-}" ]; then
    endpoint="DOCKER_HOST=${DOCKER_HOST}"
  fi

  echo "Nenhum runtime Docker-compatible acessível (${endpoint})." >&2
  echo "Inicie o Kiri (socket padrão: unix://$HOME/.kiri/run/docker.sock)" >&2
  echo "ou defina DOCKER_HOST para um socket local antes de rodar o E2E." >&2
  return 1
}
