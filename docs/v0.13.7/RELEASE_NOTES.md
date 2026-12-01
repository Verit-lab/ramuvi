# Ramuvi v0.13.7 — estabilização (candidata)

## Escopo

- Atualização transitiva do TypeScript ESLint 8.71.0 → 8.74.0 e minimatch 10.2.6 → 11.0.10 (GHSA-g3hv-75wg-m249). Apenas dependências de desenvolvimento foram alteradas.
- CI audita dependências completas com limiar moderado, sem desativar os gates anteriores.
- Corrigido seletor acessível do teste de prévia da nuvem de palavras: a ação inclui o texto auxiliar de retomada. As asserções de 1, 5, 6 e 10 respostas e de viewport permanecem.
- Versões de backend, frontend, lockfile e service worker alinhadas; cadeia de contratos mantida, sem migrations novas (V86).

## Evidências e limitações

Baseline v0.13.6 em produção: c43bcd834f60de1ce09f67059983c5df214e7212. Backup V83 restaurado isoladamente antes da migração V84–V86; health público UP; expiração de sessões confirmada no banco. O CI 46508343403 não iniciou por restrição de faturamento da conta GitHub, não por execução de testes.

Na branch de estabilização antes da atualização dos metadados: 331 testes unitários de backend aprovados; 363 testes de integração (362 aprovados, 1 ignorado); 664 testes frontend aprovados; 102 testes de operações aprovados. E2E selecionados em Compose sintético: 24 aprovados, 2 falharam pelo seletor; após correção, os 2 testes específicos passaram (Chromium e WebKit). Não equivale à suíte integral E2E no SHA final. npm audit: zero ocorrências na árvore completa no momento da execução. Lint: zero erros, 91 avisos no ciclo anterior.

## Decisão de aceite

Pré-release, não certificação de estabilidade. O template de aceite permanece NO-GO. CI oficial verde no SHA exato, homologação física/operacional, revisão de segurança e recuperação criptografada em produção ainda exigem evidências. Não há autorização para substituir atestados por resultados sintéticos nem para alterar políticas de cobrança ou proteções do repositório. A versão não introduz nova migration.
