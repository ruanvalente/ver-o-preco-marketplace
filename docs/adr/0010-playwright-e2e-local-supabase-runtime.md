# ADR 0010 — Runtime Supabase local para Playwright E2E

- **Status:** aceito
- **Data:** 2026-12-02

## Contexto

Os testes E2E precisam exercitar Auth, RLS e Storage sem depender de dados ou
segredos do projeto Supabase remoto. O CI roda em `ubuntu-latest`, enquanto o
desenvolvimento local autorizado usa Kiri no macOS.

## Decisão

Usaremos a CLI oficial do Supabase sobre um runtime Docker-compatible. Kiri é o
runtime documentado e preferencial no macOS. No CI, `ubuntu-latest` fornece o
runtime Docker-compatible disponível; não há requisito de Kiri Linux ou Docker
Desktop.

O script E2E copia as migrations versionadas para um workspace efêmero da CLI,
aplica-as localmente, executa o seed namespaced e remove o ambiente no teardown.
Nenhuma migration é executada via dashboard, MCP ou projeto remoto.

## Consequências

- A execução exige CLI Supabase e containers; o setup falha cedo se faltarem.
- O seed não contém credenciais reais. Service role, quando necessária para
  preparar/limpar dados, fica no processo server-side e nunca é passada ao
  navegador ou artifacts.
- O ambiente é descartável e isolado por run/worker.
