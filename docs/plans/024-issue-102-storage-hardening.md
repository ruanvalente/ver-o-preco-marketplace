# Plan: Issue #102 — Hardening do bucket `product-images`

## Contexto

- Issue: `#102 SECURITY: Add versioned MIME, size and path limits to product-images bucket`
- Lane: DEV-A (paralela à Lane #95)
- Base: `develop`
- Branch: `fix/issue-102-product-images-bucket-limits`

## Escopo aprovado

- Criar migration versionada e idempotente `migrations/0016_product_images_bucket_limits.sql`.
- Manter `product-images` público para leitura (`public = true`).
- Definir `file_size_limit = 5242880` (5 MB).
- Definir `allowed_mime_types = ['image/jpeg','image/jpg','image/png','image/webp']`.
- Restringir shape de path em INSERT e UPDATE para `<auth.uid()>/<arquivo>.<ext>` com uma pasta e extensão de imagem permitida.
- Manter SELECT público bucket-wide.
- Manter DELETE restrito ao owner-folder para permitir limpeza de objetos legados anteriores ao hardening; novos writes permanecem restritos.
- Atualizar docs de arquitetura/observabilidade/plano.
- Não editar migrations 0001-0015, não tocar `src/`, não usar MCP write/execute_sql/apply_migration, não aplicar em prod.

## Fora de escopo

- Validação server-side por magic bytes/conteúdo real do arquivo (issue futura #101 / spec em observability).
- Mudanças em fluxos de upload no cliente/servidor além do que já existe.
- Limpeza/migração de objetos legados já armazenados.

## Implementação

1. Migration `0016`:
   - `BEGIN/COMMIT`.
   - `INSERT INTO storage.buckets (...) VALUES (...) ON CONFLICT (id) DO UPDATE SET ...`.
   - Recriar policies de `storage.objects` para `product-images` com `DROP POLICY IF EXISTS` + `CREATE POLICY`.
   - INSERT/UPDATE: bucket correto, pasta do owner em `[1]`, `array_length(storage.foldername(name), 1) = 1`, extensão em allowlist.
   - SELECT: bucket-wide público.
   - DELETE: owner-folder, sem restringir shape para não bloquear cleanup legado.

2. Documentação:
   - `docs/architecture/supabase.md`: refletir limites do bucket e migration 0016.
   - `docs/architecture/listings.md`: documentar hardening de bucket/policies.
   - `docs/architecture/storage-policy-audit.md`: marcar hardening implementado; magic-byte continua futuro.
   - `docs/architecture/observability.md`: atualizar spec #102 como implementada nesta lane / reconciliar status.
   - Este plano.

## Riscos e compatibilidade

- Objetos legados válidos permanecem legíveis (SELECT bucket-wide inalterado).
- Objetos legados fora do novo shape podem não ser sobrescritos por UPDATE com shape restrito, mas continuam elegíveis para DELETE por owner-folder; isso favorece segurança sem impedir cleanup.
- Bucket limits são aplicados pelo Storage para novos uploads; clientes ainda precisam de validação UX/server-side existente. Magic bytes continuam pendentes.

## Rollback

- Rollback por migration forward: restaurar `file_size_limit/allowed_mime_types` e policies anteriores em nova migration versionada.
- Não editar `0016` após aplicada.

## Validação

- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run build`
