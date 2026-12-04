const DEFAULT_SITE_URL = "http://localhost:3000";

/**
 * Síncrona por design: `metadata` estático e `generateMetadata` não podem
 * depender de `headers()`. Não reutilizar `features/auth/utils/site-url.ts`:
 * aquela versão é assíncrona e lê os headers da requisição.
 */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();

  if (configured) {
    const normalized = configured.replace(/\/+$/, "");

    try {
      new URL(normalized);
    } catch {
      throw new Error(
        `NEXT_PUBLIC_SITE_URL inválida: "${configured}". Configure uma URL absoluta válida (ex.: https://veropreco.com.br).`,
      );
    }

    return normalized;
  }

  return DEFAULT_SITE_URL;
}
