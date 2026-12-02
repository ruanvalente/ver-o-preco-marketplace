# Plano 026 — Infraestrutura Playwright E2E (issue #106)

## Status

Implementado nesta branch; a execução efetiva do Supabase depende de Docker-compatible
runtime local/CI.

## Decisões

- Kiri é o runtime preferencial no macOS local. Docker Desktop, Colima e OrbStack
  não são substitutos silenciosos.
- O CI usa `ubuntu-latest` e o runtime Docker-compatible disponível no runner,
  com a CLI oficial do Supabase.
- O banco é efêmero: migrations são copiadas para o workspace local do Supabase
  e nunca são executadas no projeto remoto.
- Dados E2E usam namespace `e2e_<run_id>_<worker_id>_<entity>` e são descartáveis.
- Service role fica restrita ao setup/teardown server-side; não entra em env
  `NEXT_PUBLIC_*`, browser state ou artifacts. As fixtures autenticadas usam o
  endpoint real de password-grant com a chave publishable/anon e as contas
  sintéticas do seed, sem cliente admin.
- O CI mapeia somente `API_URL` e `ANON_KEY` do status local para as duas
  variáveis `NEXT_PUBLIC_*`; `SERVICE_ROLE_KEY` nunca é exportada.
- O provisionamento recusa endpoints não-locais e possui readiness timeout de
  120 segundos.
- Esta issue não adiciona smoke specs funcionais P0.

## Entregas

1. ADR e documentação de uso local/CI.
2. Script versionado de provisionamento, readiness, seed e teardown.
3. Workflow CI com Supabase efêmero, build/start, Playwright e artifacts.
4. Configuração Playwright com modo real explícito e falha imediata para
   placeholders.
5. Seed determinístico separado e helpers de namespace/upload sintético para o
   smoke pack futuro.
6. Fixtures `buyerContext`/`sellerContext` isoladas, com storage state em
   diretório temporário fora de `test-results` e limpeza em sucesso/falha.

## Validação

Os gates Bun são executados antes da entrega. `test:e2e` requer browsers
Playwright instalados e, para o fluxo real, runtime Docker/Kiri e autenticação
funcional fornecida pela issue de smoke futura. A validação de containers
depende de Docker/Kiri disponível; ausência desse runtime local não autoriza
instalar software nem acessar Supabase remoto.
