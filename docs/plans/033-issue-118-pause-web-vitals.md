# Plano executado — Issue #118 — Pausar coleta de Web Vitals

- Issue: #118 `[P1] Coletor de Web Vitals sem autenticação, sem rate limit e sem leitor`.
- Decisão aprovada: pausar a coleta. Registrada em `docs/adr/0016-pause-web-vitals-collection.md`.
- Base: `develop` @ `2604465`.
- Branch: `fix/issue-118-pause-web-vitals` (criada a partir de `develop`; sem commit/push).
- Tipo: mudança pequena e pontual; sem migration, sem dados e sem segredos.

## Critérios de aceite

- **AC-01 — Rota pausada:** `POST /api/observability/web-vitals` responde
  imediatamente `410` com `{ ok: false, code: "paused" }` e
  `Cache-Control: no-store`, sem ler headers/corpo, sem env checks, sem logs e
  sem chamar `getServiceRoleSupabaseClient`/`from`/`insert`. Qualquer Origin e
  qualquer payload (inclusive inválido ou >2 KB) recebem a mesma resposta.
- **AC-02 — Cliente silencioso em produção:** `reportWebVital` mantém assinatura,
  allowlist TTFB/FCP/LCP/CLS/INP, sanitização e `console.info` em dev; em
  produção retorna antes de resolver `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` e antes
  de `sendBeacon`, sem nova variável e sem lançar erro.
- **AC-03 — Testes do contrato:** testes da rota cobrem payload antes válido com
  Origin válido/forjado/ausente, body inválido e >2 KB, flood de 100 requisições
  com variação de Origin/corpo, ausência de env de service role, zero chamadas
  de persistência e `Request.prototype.text` não lido. Testes do cliente cobrem
  a ausência de beacon em produção com e sem endpoint, além de dev,
  sanitização e allowlist.
- **AC-04 — Documentação:** ADR-0016, plano executado, entradas datadas em
  `docs/architecture/observability.md` e
  `docs/architecture/web-vitals-baseline.md` e comentários em `.env.example`
  indicando que o endpoint é ignorado durante a pausa.

## Arquivos alterados

- `src/app/api/observability/web-vitals/route.ts` — corpo substituído pelo
  retorno `410`; imports, constantes, tipos, validações, env checks, logs e
  insert removidos. Assinatura mantida com `_request` para os testes.
- `src/app/api/observability/web-vitals/route.test.ts` — reescrito para o
  contrato `410`, com mock de `@/lib/supabase/service-role` mantido apenas para
  provar que não é chamado.
- `src/components/performance/report-web-vital.ts` — JSDoc atualizado para
  ADR-0016; guarda de produção antes de qualquer transporte; dev log mantido.
- `src/components/performance/report-web-vital.test.ts` — três testes de beacon
  convertidos em um teste de que produção não envia e não loga.
- `docs/plans/033-issue-118-pause-web-vitals.md` — este plano.
- `docs/adr/0016-pause-web-vitals-collection.md` — decisão Accepted.
- `docs/architecture/observability.md` — entrada datada de pausa, contrato
  `410` e ausência de leitor; seções antigas de #99 preservadas como histórico.
- `docs/architecture/web-vitals-baseline.md` — nota de que o procedimento local
  permanece indicativo e não há baseline nova.
- `.env.example` — apenas comentários sobre o endpoint ignorado na pausa.

## Fora de escopo

- `web-vitals.tsx`, `src/app/layout.tsx`, `src/lib/supabase/service-role.ts`,
  `migrations/`, `docs/migrations-applied.md`, `opencode.json` e `AGENTS.md`.
- Alteração de dados, aplicação de migration, uso de MCP do Supabase, deploy,
  push ou commit.
- Rate limit, chave de API, dashboard/leitor novo ou reativação da coleta.

## Riscos

- Clientes que ainda enviam beacons passam a receber `410`; isso é esperado e
  não afeta a interface.
- Métricas de produção deixam de ser coletadas; nenhuma análise nova pode ser
  justificada por dados antigos ou pelo console local.
- A tabela e os dados permanecem intactos, mas sem leitor definido; reativar
  sem ADR novo restaura o risco original de inundação.

## Rollback

Reverter os dois arquivos de implementação e seus testes, além das entradas de
documentação desta lane. Não há rollback de dados, migration ou segredo: tabela,
dados, migrations e `src/lib/supabase/service-role.ts` não foram alterados. A
reativação depende de novo ADR com rate limit enforcado e leitor definido.

## Validação

- `bun run test -- src/app/api/observability/web-vitals/route.test.ts src/components/performance/report-web-vital.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run build`

### Resultado executado

- Testes focados: 2 arquivos / 8 testes passados (exit 0).
- `typecheck`: passou (exit 0).
- `lint`: passou (exit 0, 0 erros). Restam warnings: os já existentes em
  `.opencode/skills/...` e um aviso de `_request` não usado na rota, parâmetro
  exigido pelo contrato dos testes.
- Suíte completa: 83 arquivos / 610 testes passados (exit 0).
- `build`: passou (exit 0); rota `/api/observability/web-vitals` permanece
  dinâmica (`ƒ`).
