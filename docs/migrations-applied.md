# Migrations aplicadas — registro

Registro das migrations do projeto `veropreco` (Supabase, projeto
`rmwjcopfnmufveprdyfm`), criado a partir da auditoria somente leitura de
03/12/2026 (`~/workspace/supabase-audit/audit-report.md`).

> As migrations 0001–0018 foram aplicadas pelo Ruan, direto no painel do
> Supabase. Aplicar pelo painel não cria o rastreamento do CLI
> (`supabase_migrations.schema_migrations` não existe no banco), por isso
> as datas exatas de cada uma não estão registradas no banco e estão
> marcadas abaixo como "a confirmar" — não foram inventadas.
>
> As migrations 0019–0022 foram aplicadas em 03/12/2026 via conexão MCP
> com escrita, com autorização explícita do Ruan para este plano, e estão
> registradas no PR que as introduziu. Fora desse plano, migrations
> continuam sendo aplicadas pelo Ruan, no painel do Supabase.

## Ritual

- A cada migration aplicada, atualizar este arquivo no mesmo PR/commit,
  com versão, arquivo, data, ambiente, responsável e método.
- Nunca aplicar migrations por agente sem autorização explícita do Ruan
  para aquele plano específico.

## Tabela

| Versão | Arquivo | Status na auditoria de 03/12/2026 | Data de aplicação | Ambiente | Aplicado por | Método |
|---|---|---|---|---|---|---|
| 0001 | 0001_init.sql | Placeholder, nada a verificar | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0002 | 0002_profiles.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0003 | 0003_products.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0004 | 0004_listing_images.sql | Aplicada, com drift de grant (anon com EXECUTE em `replace_product_images`, corrigido em 03/12/2026, ver 0019) | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0005 | 0005_favorites.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0006 | 0006_profile_avatars.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0007 | 0007_chat.sql | Aplicada, com drift de grant (anon com EXECUTE em funções de chat, corrigido em 03/12/2026, ver 0019). Correção só de arquivo em 04/12/2026 (#144, ADR-0012): removido o `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY` redundante — nunca executável como `postgres` (tabela de `supabase_realtime_admin`); RLS já habilitado pela extensão. Sem mudança de estado em produção, sem nova migration. | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0008 | 0008_chat_rls_recursion_fix.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0009 | 0009_profile_auth_sync.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0010 | 0010_chat_signed_url_authorization.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0011 | 0011_products_catalog_index.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0012 | 0012_seller_chat_metrics.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0013 | 0013_full_text_search.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0014 | 0014_fix_search_ambiguous_id.sql | Aplicada (indistinguível da 0015 pelos objetos) | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0015 | 0015_tighten_fuzzy_search.sql | Aplicada (indistinguível da 0014 pelos objetos) | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0016 | 0016_product_images_bucket_limits.sql | Aplicada | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0017 | 0017_web_vital_events.sql | Aplicada parcialmente / com drift (policy e CHECK de `navigation_type` divergiam do arquivo — issue #132, corrigido em 03/12/2026, ver 0021) | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0018 | 0018_public_table_privileges.sql | Aplicada (só existe na branch develop; ACLs das 9 tabelas public batem exatamente com o arquivo) | a confirmar | produção (veropreco) | Ruan | Painel do Supabase |
| 0019 | 0019_fix_anon_execute_grants.sql | Aplicada em 03/12/2026 — registra os REVOKEs de anon (#130, #131) e os índices de FK (#134) já aplicados no banco | 2026-12-03 | produção (veropreco) | Agente, com autorização explícita do Ruan | Conexão MCP com escrita |
| 0020 | 0020_product_images_active_policy.sql | Aplicada em 03/12/2026 — policy do bucket product-images restrita a produtos ativos + dono (#116) | 2026-12-03 | produção (veropreco) | Agente, com autorização explícita do Ruan | Conexão MCP com escrita |
| 0021 | 0021_align_web_vital_events_0017.sql | Aplicada em 03/12/2026 — alinha policy e CHECK de `navigation_type` com o arquivo da 0017 (#132) | 2026-12-03 | produção (veropreco) | Agente, com autorização explícita do Ruan | Conexão MCP com escrita |
| 0022 | 0022_fix_handle_updated_at_and_profiles_rls.sql | Aplicada em 03/12/2026 — `search_path` de `handle_updated_at` e policies de `profiles` com `(select auth.uid())` (#134) | 2026-12-03 | produção (veropreco) | Agente, com autorização explícita do Ruan | Conexão MCP com escrita |
| 0023 | 0023_restrict_profiles_select_columns.sql | Aplicada em 03/12/2026 — SELECT em `profiles` passa a ser por coluna (só as 6 colunas públicas) para anon e authenticated (#121) | 2026-12-03 | produção (veropreco) | Agente, com autorização explícita do Ruan | Conexão MCP com escrita |
| 0024 | 0024_restrict_product_images_writes_to_server.sql | Aplicada em 03/12/2026 — remove as policies de INSERT e UPDATE de authenticated no bucket product-images; upload passa a ser só pela rota `POST /api/uploads/listings` (#129) | 2026-12-03 | produção (veropreco) | Agente, com autorização explícita do Ruan | Conexão MCP com escrita |

## Ajustes pontuais feitos em 03/12/2026, antes das migrations 0019–0022

Estes ajustes foram feitos via conexão MCP com escrita, a pedido do Ruan,
e agora estão registrados como migration 0019:

- `REVOKE EXECUTE ON FUNCTION public.bump_conversation_activity() FROM anon` (#130)
- `REVOKE EXECUTE ON FUNCTION public.get_or_create_conversation(uuid) FROM anon` (#131)
- `REVOKE EXECUTE ON FUNCTION public.get_chat_conversations(integer, integer) FROM anon` (#131)
- `REVOKE EXECUTE ON FUNCTION public.replace_product_images(uuid, jsonb) FROM anon` (#131)
- `CREATE INDEX CONCURRENTLY favorites_product_id_idx ON public.favorites (product_id)` (#134, item 5)
- `CREATE INDEX CONCURRENTLY messages_sender_id_idx ON public.messages (sender_id)` (#134, item 5)

## Pendências (não aplicadas neste plano)

- Bucket `veropreco` (#135): propósito a confirmar pelo Ruan antes de apagar ou documentar. Nada foi apagado.
- `pg_trgm` no schema `public` (#134): mover para o schema `extensions` exige planejamento e teste; não foi feito.
- Leaked password protection (#134): toggle no painel do Supabase (Auth), não é migration.
- `protect_message_read_state()` ainda tem EXECUTE para `anon` (#131): fora do escopo aprovado para a 0019.
- Índices sem uso e multiple permissive policies (#134): avaliar antes de remover/consolidar.
