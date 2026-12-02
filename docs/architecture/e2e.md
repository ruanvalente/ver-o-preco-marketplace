# Playwright E2E

## Local

O runtime suportado/documentado no macOS é [Kiri](https://github.com/getkiri/kiri),
com a CLI oficial do Supabase instalada separadamente. Não presumimos que Kiri
esteja instalado e não o substituímos silenciosamente por Docker Desktop,
Colima ou OrbStack.

Com Kiri em execução:

```sh
E2E_RUN_ID=local E2E_WORKER_ID=0 bash scripts/e2e/supabase.sh setup
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<chave-anon-local> \
E2E_REAL=1 bun run test:e2e
bash scripts/e2e/supabase.sh stop
```

O setup copia `migrations/` para um projeto Supabase efêmero e roda `db reset`
localmente. Ele recusa URLs não-locais e falha após 120s se a API não ficar
pronta. A readiness consulta `/rest/v1/` com a `ANON_KEY` obtida
silenciosamente de `supabase status -o env`; a chave nunca é impressa. A saída
do `supabase start` também é capturada e, em falhas, passa por redaction de
chaves, tokens, Bearer/JWT e linhas tabulares de credenciais. Nunca aponte esse
comando para o projeto remoto.

## CI

O job `e2e` usa `ubuntu-latest`, `supabase/setup-cli` e o runtime
Docker-compatible já disponível no runner. O ambiente é criado com o namespace
`e2e_<github.run_id>_<worker_id>`, populado pelo seed local e removido em
`if: always()`. O app roda via build/start e artifacts do Playwright são
retidos por sete dias.

Como `realtime.messages` já tem RLS habilitado e a CLI não pode alterar essa
tabela gerenciada, o CI define `E2E_SUPABASE_SKIP_REALTIME_RLS_ENABLE=1`.
O harness remove somente o `ALTER TABLE` redundante da cópia descartável de
`0007_chat.sql`; as migrations versionadas e a execução local permanecem
inalteradas, assim como as políticas de autorização Realtime.

## Segurança e isolamento

Fixtures futuras devem usar `e2e/fixtures.ts`, storage states somente em
`testInfo.outputPath` e uploads sintéticos. Service role, se necessária para
setup/cleanup server-side, nunca deve ser enviada a `NEXT_PUBLIC_*`, browser,
storageState, trace, screenshot, vídeo ou log. O seed não contém credenciais
reais; as contas usam domínio `.example.test` e senha exclusiva do ambiente
efêmero.

## Autenticação das fixtures

`e2e/fixtures.ts` fornece `publicContext`, além de `buyerContext` e
`sellerContext` isolados. As sessões são criadas pelo endpoint real de
password-grant do Supabase local usando somente a publishable/anon key e as
credenciais sintéticas do seed; service-role nunca é usada no browser. O
storage state fica em diretório temporário do sistema durante o teste (não em
`test-results`/artifacts) e é removido mesmo em falha. Os contexts autenticados
não devem ser usados para mascarar ownership: ações sob teste passam sempre
pelas políticas RLS do usuário autenticado.

O teardown encerra e remove o workspace efêmero inteiro (`supabase stop` e
remoção de `.e2e/supabase`), portanto usuários, perfis, listings, Storage,
favoritos, conversas e mensagens não sobrevivem. Isso é deliberadamente
apenas local/CI; não há DROP/TRUNCATE nem escrita MCP remota.
