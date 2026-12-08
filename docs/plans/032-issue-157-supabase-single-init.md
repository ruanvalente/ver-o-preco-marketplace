# Issue #157 — Inicialização do Supabase no CI

- Alterar apenas o workflow de CI, o harness do Supabase, seus testes e a documentação de E2E.
- Habilitar a inicialização única quando houver opt-in em runner descartável do GitHub Actions e a inspeção do workspace e do Docker confirmar que o projeto está ausente.
- Confirmar prontidão REST, migrations e autenticação de comprador e vendedor antes das suítes. Bloquear o job se a verificação falhar.
- Manter reset local ou quando o estado for reutilizado ou indeterminado. Permitir forçar reset no disparo manual.
- Validar sintaxe, comportamento do harness e os checks da PR em `develop`. Comparar os resultados com a matriz experimental da issue.
