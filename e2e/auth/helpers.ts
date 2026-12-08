import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { e2ePassword } from "../e2e-password";

function localSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):/.test(url)) {
    throw new Error("Auth E2E requires local NEXT_PUBLIC_SUPABASE_URL.");
  }
  return url;
}

function readStatusValues(): Map<string, string> {
  const workspace =
    process.env.E2E_WORKSPACE ?? path.join(process.cwd(), ".e2e", "supabase");
  let status: string;
  try {
    status = execFileSync(
      "supabase",
      ["status", "-o", "env", "--workdir", workspace],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch {
    throw new Error("Auth E2E requires local Supabase status (scripts/e2e/supabase.sh setup).");
  }
  const values = new Map<string, string>();
  for (const line of status.split("\n")) {
    const match = line.match(/^(?:export\s+)?([A-Z_]+)\s*=\s*"?([^"\s]+)"?\s*$/);
    if (match) values.set(match[1], match[2]);
  }
  return values;
}

function serviceRoleKey(): string {
  const fromEnv = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (fromEnv) return fromEnv;
  const values = readStatusValues();
  const key = values.get("SERVICE_ROLE_KEY") ?? values.get("SECRET_KEY");
  if (!key) throw new Error("supabase status did not report a SERVICE_ROLE_KEY or SECRET_KEY.");
  return key;
}

export function uniqueEmail(prefix: string, parallelIndex: number): string {
  const run = process.env.E2E_RUN_ID ?? "local";
  const worker = process.env.E2E_WORKER_ID ?? "0";
  return `e2e_${run}_${worker}_${parallelIndex}.${prefix}.${randomUUID().slice(0, 8)}@example.test`;
}

export async function createConfirmedUser(
  request: APIRequestContext,
  email: string,
): Promise<{ userId: string; email: string }> {
  const url = localSupabaseUrl();
  const key = serviceRoleKey();
  const response = await request.post(`${url}/auth/v1/admin/users`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    data: {
      email,
      password: e2ePassword(),
      email_confirm: true,
      user_metadata: { full_name: "E2E Recovery User" },
    },
  });
  expect(response.status(), "create disposable auth user").toBe(200);
  const body = (await response.json()) as { id?: string; email?: string };
  if (!body.id || !body.email) throw new Error("Admin user creation returned no id/email.");
  return { userId: body.id, email: body.email };
}

export async function expectNoRawSupabaseError(page: Page): Promise<void> {
  const alerts = page.getByRole("alert");
  const count = await alerts.count();
  for (let i = 0; i < count; i++) {
    const text = (await alerts.nth(i).textContent()) ?? "";
    expect(text).not.toMatch(/supabase|postgres|sql|jwt|pgrst|stack trace/i);
  }
}
