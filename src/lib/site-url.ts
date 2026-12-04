const DEFAULT_SITE_URL = "http://localhost:3000";

/**
 * URL pública da aplicação, usada em metadados (metadataBase, canonical,
 * Open Graph) e em JSON-LD.
 *
 * Síncrona por design: metadados estáticos e `generateMetadata` não podem
 * depender de `headers()`. Em produção, prefira configurar
 * `NEXT_PUBLIC_SITE_URL`. Sem ela, usamos o fallback local.
 *
 * Não reutilizar `features/auth/utils/site-url.ts`: aquela versão é assíncrona
 * e lê os headers da requisição, o que não funciona fora de um contexto de
 * request (por exemplo, no `metadata` estático do layout).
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
