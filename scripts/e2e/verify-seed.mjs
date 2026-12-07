import { readFile } from "node:fs/promises";

async function verifySeed() {
  const [passwordPath, namespace] = process.argv.slice(2);
  const password = (await readFile(passwordPath, "utf8")).trim();
  const url = process.env.E2E_VERIFY_API_URL;
  const headers = {
    apikey: process.env.E2E_VERIFY_ANON_KEY,
    "Content-Type": "application/json",
  };

  for (const role of ["seller", "buyer"]) {
    const response = await fetch(new URL("/auth/v1/token?grant_type=password", url), {
      method: "POST",
      headers,
      body: JSON.stringify({ email: `${namespace}.${role}@example.test`, password }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error("Fixture authentication failed");
  }
}

verifySeed().catch(() => {
  console.error("Não foi possível autenticar as fixtures do seed E2E.");
  process.exitCode = 1;
});
