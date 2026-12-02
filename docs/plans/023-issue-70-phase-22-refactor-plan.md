## 1. Objetivo

Registrar o plano técnico aprovado para a épica #70 (Phase 22 — React component architecture). As migrações são incrementais e preservam comportamento, APIs públicas, UX, acessibilidade, testes existentes, integrações e regras de negócio. Não há mudança de schema, dependências, formatter, deploy ou escrita no GitHub nesta fase.

Escopo: filhas #75, #78, #79, #80, #81, #82, #83 e #84.

## 2. Lanes e ownership

| Lane | Issue | Foco | Dependência | Limite de atuação |
| --- | --- | --- | --- | --- |
| A | #75 | Extrair as seções de campos de `listing-form.tsx` para `listing-form-fields.ui.tsx` | — | Apenas `listing-form.tsx`, novo `.ui.tsx` e verificação de `listing-form.test.tsx` |
| B | #78 | Mover acesso a dados do chat para hooks/serviço cliente, unificar mapper | — | Chat; sem mudar props, estados renderizados ou caminhos de retry |
| C | #79 | Desacoplar products ↔ favorites no boundary de rota | — | Rotas passam `favoriteProductIds`; nenhum import de favorites service em componentes de products |
| D | #80 | Alinhar taxonomia de categorias e opções de polos | — | Configuração estática; `games` e polos derivados de `LOCATION_OPTIONS` |
| E | #81 | Remover código morto de auth, profile e config | — | Arquivos/exports sem importers; página pública de perfil usa `getProfile` |
| F | #82 | Relocar teste do serviço de dashboard e cobrir agregação | — | Teste em `features/listings/tests/`; teste de `dashboard.service.ts` com três upstreams |
| G | #83 | Extrair estado "fora do intervalo" do catálogo e compartilhar `FormAlert` | Após A e C | Novo `.ui.tsx` do catálogo e `FormAlert` em `components/ui/`; atualizar importers |
| H | #84 | Comentários em inglês e fechamento da convenção de nomes | Após todas as lanes | Arquivos novos/materialmente alterados; documentar a exceção em `docs/` |

A Lane G depende de A e C para evitar edições concorrentes nos importers de `FormAlert`. A Lane H é a última e consolida o diff. Este plano **não** cria `docs/architecture/naming-convention.md`: esse registro pertence à Lane H.

## 3. Decisões do Architect

- **A1** — #84 atua somente em arquivos novos ou materialmente alterados. Não há rename cosmético em massa. A exceção documentada fica registrada pela Lane H: nomes reservados do Next.js e a convenção existente `*.actions.ts` permanecem, e comentários legados só são traduzidos quando o arquivo for efetivamente alterado. UI copy continua pt-BR.
- **A2** — A inclusão de `games` em #80 é uma correção de configuração autorizada, não uma nova regra de negócio nem uma abstração de navegação com banco de dados.
- **A6** — Em #75, não extrair helper para o chevron repetido três vezes: não há abstração por antecipação.
- **A7** — Sem escrita no GitHub (issues, comentários, fechamento, push). A preparação do PR ocorre somente após Architect Review ✓ e QA ✓.
- **A4** — `getProfileById` é equivalente a `getProfile`; a Lane E remove o alias duplicado e aponta a página pública de perfil para `getProfile`.
- **A5** — Os upstreams de `dashboard.service.ts` são exatamente `getProfile`, `getOwnerListingDashboard` e `getSellerChatMetrics`. O teste de agregação da Lane F mocka esses três serviços.
- **A8** — `FavoriteButton` consome `setFavoriteAction`; `getFavoriteProductIds` não é lido dentro de products — os IDs chegam por props da rota (C).
- **A9** — `FormAlert` fica sem acoplamento com auth: a Lane G move o componente para `components/ui/` e atualiza os importers. Até lá, a Lane A mantém o import atual, sem expandir escopo.

## 4. Estratégia de testes e riscos

- **#79 — SSR/cache:** manter a deduplicação do serviço de favorites e a saída renderizada; validar catalog/home após mover a busca de IDs para as rotas. Risco: fronteira de cache/SSR.
- **#78 — Realtime/retry:** testes focados dos hooks; preservar signed URLs, rollback e catch-up idênticos. Risco: caminhos de retry e Realtime.
- **#81 — RLS/perfil:** remoção de código morto não altera RLS nem escrita; validar ausência de importers e o uso de `getProfile` na página pública. Risco: referência residual a métodos removidos.
- **#75/#83 — ARIA/copy:** preservar `id`, `label`, `aria-describedby`, ordem de foco, textos pt-BR e estados. `listing-form.test.tsx` continua passando sem edição de assertions. Risco: quebra de acessibilidade ou de contrato de props.
- **#84 — diff controlado:** revisar o diff final para garantir que apenas arquivos novos/materialmente alterados foram tocados e que nenhuma UI string foi traduzida. Risco: difusão do refactor fora do escopo.

## 5. Validação final

Após a integração das lanes, o Orchestrator executa os quatro gates:

- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run build`

Validações locais de cada lane são focadas (testes do próprio módulo); a suíte completa e o build não são executados em paralelo durante as edições.
