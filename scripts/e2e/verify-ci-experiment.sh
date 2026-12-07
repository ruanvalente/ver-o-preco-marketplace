#!/usr/bin/env bash
set -euo pipefail

api_url="$1"
anon_key="$2"
case "$api_url" in http://127.0.0.1:*|http://localhost:*|http://\[::1\]:*) ;; *) exit 1 ;; esac

expected_versions="$(printf '%s\n' migrations/*.sql | sed -E 's#^migrations/([0-9]+)_.*#\1#' | sort)"
applied_versions="$(docker exec supabase_db_ver-o-preco-e2e psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c 'select version from supabase_migrations.schema_migrations order by version')"
if [[ "$expected_versions" != "$applied_versions" ]]; then
  echo "Applied migration versions differ from the checkout." >&2
  exit 1
fi

node - "$api_url" "$anon_key" <<'NODE'
const fs = require("node:fs");
const [url, key] = process.argv.slice(2);
const headers = { apikey: key, "Content-Type": "application/json" };

async function verify() {
  const rest = await fetch(url + "/rest/v1/", { headers, signal: AbortSignal.timeout(5000) });
  if (!rest.ok) throw new Error("REST unavailable");
  const password = fs.readFileSync(".e2e/supabase/e2e-password", "utf8").trim();
  for (const fixture of ["seller", "buyer"]) {
    const email = `e2e_${process.env.E2E_RUN_ID}_${process.env.E2E_WORKER_ID}_0.${fixture}@example.test`;
    const response = await fetch(url + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Fixture authentication failed");
    await response.body.cancel();
  }
}
verify().catch(() => {
  console.error("REST readiness or fixture authentication failed.");
  process.exitCode = 1;
});
NODE
