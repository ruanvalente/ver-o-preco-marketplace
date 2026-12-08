# Playwright E2E

## Local

O runtime suportado/documentado no macOS é [Kiri](https://github.com/getkiri/kiri),
com a CLI oficial do Supabase instalada separadamente. Não presumimos que Kiri
esteja instalado e não o substituímos silenciosamente por Docker Desktop,
Colima ou OrbStack.

O harness resolve o runtime assim (`scripts/e2e/docker-runtime.sh`):

1. Se `DOCKER_HOST` já estiver definido, ele é respeitado — mas apenas se for
   local (`unix://`, named pipe do Windows ou `tcp://` para loopback).
   `DOCKER_HOST` remoto é recusado; este harness é local/CI e nunca provisiona
   containers fora da máquina.
2. Sem `DOCKER_HOST`, o socket padrão documentado do Kiri
   (`$HOME/.kiri/run/docker.sock`) é usado quando existe. A CLI do Supabase não
   lê os contextos do Docker, por isso sem essa detecção ela cairia no socket do
   Docker Desktop.
3. Sem socket Kiri, o comportamento padrão do runtime local é mantido.
4. Se nenhum runtime responder, o setup falha cedo com instruções (iniciar o
   Kiri ou definir `DOCKER_HOST` local) em vez de um erro cru do daemon.

O setup remove containers/volumes remanescentes do projeto efêmero
(`ver-o-preco-e2e`) antes de iniciar, e o teardown também os remove. Isso torna
execuções consecutivas recuperáveis: alguns runtimes Docker-compatible, como o
Kiri, não reiniciam containers do Supabase que ficaram em estado `exited`.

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

O banco local e o hospedado têm *default privileges* diferentes. A migration
`0018_public_table_privileges.sql` declara os privilégios da aplicação sem
depender desses defaults; o setup não injeta mais bootstrap de ACL. RLS
continua sendo a fronteira de autorização. O gate local e o modo external
local da CI executam
`scripts/e2e/privileges.sql` no contêiner PostgreSQL efêmero: confere a
matriz de grants efetivos e testa o INSERT de telemetria com
`SET LOCAL ROLE service_role` e `ROLLBACK`, sem chave de serviço no navegador
ou nos artefatos Playwright. O seed separa
comprador, vendedor e anúncio pelo `parallelIndex` dos quatro workers.
O Playwright usa `next build` + `next start` tanto localmente quanto no CI,
evitando recompilação sob carga no servidor de desenvolvimento.

O seed de usuários espelha o formato criado pela Auth API (`instance_id`, tokens
de confirmação/recuperação/troca como `''`, `email_change` vazio e metadados
`raw_app_meta_data`/`raw_user_meta_data`). Inserir apenas as colunas básicas faz
o GoTrue falhar ao autenticar por password com erro de schema.

## CI

GitHub Actions emite linhas `e2e_provision` com fase, duração em segundos e
código de saída. Para coletar localmente, use `E2E_PHASE_TIMINGS=1`. A duração
de `stack_start` inclui o trabalho do CLI e de Docker, inclusive eventuais
downloads; não é um tempo isolado de pull. Nenhuma chave, credencial ou saída
bruta do CLI entra nessas linhas. Para comparar mudanças de provisionamento
(#157), registre a mediana de no mínimo cinco execuções comparáveis por
variante e mantenha os gates de E2E e Live Policies.

Nos runners descartáveis Linux do GitHub Actions, o CI usa a inicialização
única quando o workspace e os recursos Docker do projeto estão ausentes.
Após a prontidão REST, o setup compara as versões de migrations aplicadas e
confere o login de comprador e vendedor do seed daquela execução. Se a
verificação falhar, os testes não iniciam. O modo local, runners reutilizados
ou com estado indeterminado seguem com o reset e a checagem REST posterior.

Na [matriz da #157](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47850253333),
cinco amostras por variante reduziram a mediana do provisionamento de 92 s
para 75 s no E2E (18,5%) e de 101 s para 85 s no Live Policies (15,8%).
As verificações também passaram em
[execução limpa e rerun](https://github.com/ruanvalente/ver-o-preco-marketplace/actions/runs/47852927607).
Se o problema persistir após um rerun, execute o workflow manualmente com
**Run the explicit Supabase reset in disposable test jobs** habilitado.
O rerun de um job conserva os parâmetros da execução original.

O harness com stubs roda uma vez, em paralelo ao check de código, sem subir
Docker nem baixar o Supabase CLI. E2E e Live Policies bloqueiam se o harness
falhar. Em caso de falha, baixe `e2e-infra-diagnostics` na página da execução
para ver o código de saída e a linha reportada pelo harness. Para falhas de
navegador, consulte os artefatos Playwright existentes. Se a causa for
transitória, use **Re-run failed jobs** na mesma execução do GitHub Actions,
ou `gh run rerun RUN_ID --failed` com a sua sessão autenticada.

A versão do Supabase CLI fica fixa em `SUPABASE_CLI_VERSION` no workflow.
Ao atualizar o pin, valide os dois jobs com Supabase efêmero antes de merge.
As metas e o protocolo de comparativo estão no
[plano da issue #155](../plans/031-issue-155-ci-reliability.md).

O job `e2e` usa `ubuntu-latest`, `supabase/setup-cli` e o runtime
Docker-compatible já disponível no runner. O ambiente é criado com o namespace
`e2e_<github.run_id>_<worker_id>`, populado pelo seed local e removido em
`if: always()`. O app roda via build/start e artifacts do Playwright são
retidos por sete dias.
O job `e2e` instala Chromium para os perfis desktop e mobile. A matriz
`scripts/e2e/privileges.sql` roda uma única vez nesse stack, dentro de
`scripts/e2e/run.sh`, inclusive em `E2E_SUPABASE_EXTERNAL=1`. Se a matriz
falhar, o runner não inicia o Playwright. A transação do INSERT
`service_role` é revertida.

`realtime.messages` já tem RLS habilitado pela própria extensão, e o
`postgres` não pode alterar essa tabela gerenciada (dono
`supabase_realtime_admin`), então o `ALTER TABLE ... ENABLE ROW LEVEL
SECURITY` redundante foi removido de `migrations/0007_chat.sql` (issue
#144, ADR-0012). As migrations são copiadas verbatim para o workspace
efêmero, sem nenhum strip, e o guarda SQL de live-policies prova que o
RLS está habilitado lendo o catálogo (`relrowsecurity`), em vez de
tentar ativá-lo.

O job `live-policies` tem um stack efêmero independente. Ele executa
`scripts/e2e/privileges.sql` e `scripts/e2e/live-policies.sql` antes de rodar
`bun run test:e2e:live`. A suíte usa as fixtures de requisição do Playwright
e o cliente Supabase, sem instalar ou iniciar Chromium. Ela valida downloads
no bucket privado de fotos de anúncios, o acesso ao Storage de chat e
avatares e a entrega de mensagens via Realtime. O teste envia a mensagem
após o evento de prontidão de Postgres Changes.

Para comparar a otimização da #159, use execuções verdes com o mesmo tipo
de evento e condições de cache comparáveis. Compare separadamente a
duração do Live Policies e o tempo total da CI: remover a instalação do
navegador desse job não garante ganho equivalente no tempo total se o E2E
continuar sendo o job mais demorado.

Nos testes de imagens de anúncios, aguarde o seletor ficar habilitado
(após o React conectar os eventos), a resposta do upload e a prévia do
arquivo esperado. **Publicar anúncio** habilitado não indica que o arquivo foi
processado. A regressão da #163 retém temporariamente os scripts no navegador
para exercitar esse estado, sem esperas fixas ou retries adicionais.

## Segurança e isolamento

Fixtures futuras devem usar `e2e/fixtures.ts`, storage states somente em
`testInfo.outputPath` e uploads sintéticos. Service role, se necessária para
setup/cleanup server-side, nunca deve ser enviada a `NEXT_PUBLIC_*`, browser,
storageState, trace, screenshot, vídeo ou log. O seed não contém credenciais
reais; as contas usam domínio `.example.test` e senha exclusiva do ambiente
efêmero: a senha é gerada por execução pelo `scripts/e2e/supabase.sh`
(issue #119), substituída no seed do workspace e lida pelas fixtures de
`$WORKSPACE/e2e-password` (ou de `E2E_PASSWORD`), sem nenhuma senha literal
versionada.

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

## Chave de servidor no E2E de navegador

O upload de anúncios usa a rota real com o bucket privado. No modo
`E2E_REAL=1`, o processo que inicia o Next.js lê a chave de servidor somente
da instância efêmera cujo endpoint corresponde ao Supabase local configurado.
A chave não é passada ao build, aos workers do Playwright, ao navegador,
ao ambiente do workflow ou aos artefatos. O job Live Policies permanece
separado.
