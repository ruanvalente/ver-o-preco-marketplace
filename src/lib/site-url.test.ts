import { afterEach, describe, expect, it, vi } from "vitest";

import { getSiteUrl } from "./site-url";

describe("getSiteUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("usa NEXT_PUBLIC_SITE_URL quando configurada", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://veropreco.exemplo.com");

    expect(getSiteUrl()).toBe("https://veropreco.exemplo.com");
  });

  it("remove barras finais da URL configurada", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://veropreco.exemplo.com///");

    expect(getSiteUrl()).toBe("https://veropreco.exemplo.com");
  });

  it("rejeita URL configurada inválida com mensagem clara", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "não-é-uma-url");

    expect(() => getSiteUrl()).toThrowError(/NEXT_PUBLIC_SITE_URL inválida/);
  });

  it("rejeita URL configurada sem protocolo", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "veropreco.exemplo.com");

    expect(() => getSiteUrl()).toThrowError(/NEXT_PUBLIC_SITE_URL inválida/);
  });

  it("ignora valor em branco e usa o fallback local", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "   ");

    expect(getSiteUrl()).toBe("http://localhost:3000");
  });

  it("usa o fallback local quando a variável não está definida", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

    expect(getSiteUrl()).toBe("http://localhost:3000");
  });
});
