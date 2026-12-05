import { readFileSync } from "node:fs";
import { join } from "node:path";

// Issue #119: the E2E seed password is generated per run by
// scripts/e2e/supabase.sh and written to $WORKSPACE/e2e-password (mode 600,
// removed with the ephemeral workspace). It is never a literal in the
// repository. An operator may override it with E2E_PASSWORD.
//
// The workspace file is looked up in E2E_WORKSPACE first, then in the
// default .e2e/supabase workspace: in the CI external mode run.sh points
// E2E_WORKSPACE at a fresh temp dir, while setup provisioned the default
// workspace, so the fallback is what finds the file there.
export function e2ePassword(): string {
  const fromEnv = process.env.E2E_PASSWORD;
  if (fromEnv) return fromEnv;
  const candidates = [
    process.env.E2E_WORKSPACE,
    join(process.cwd(), ".e2e", "supabase"),
  ];
  for (const workspace of candidates) {
    if (!workspace) continue;
    try {
      const password = readFileSync(join(workspace, "e2e-password"), "utf8").trim();
      if (password) return password;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error(
    "E2E seed password not found: run scripts/e2e/supabase.sh setup first (or set E2E_PASSWORD).",
  );
}
