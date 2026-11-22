# Ramuvi v0.12.4 — backlog de refatoração arquitetural, orientado por evidências

**Estado:** propostas após diagnóstico E0–E2 da v0.12.3, **não autorizadas automaticamente** para alterações de API, schema, visual ou domínio. Método baseado nas classes de dependência de `untangle-codebase`, nos princípios SOLID/DRY/KISS/YAGNI e nos gates D12-ENG-01 (`docs/v0.12/ENGINEERING_AUDIT_AND_REFACTOR_PLAN.md`).

| Ordem | Fatia candidata | Pergunta/critério de diagnóstico | Evidência de aceite / limites |
|---|---|---|---|
| 1 — P1 | Reconciliar fallback de Jornadas para credenciais `DEVICE` quando conta OIDC está ativa e flag desabilitada (`verified-study-api.ts`) | Um login de conta deve autorizar conteúdos locais de outro estudante sem escolha expressa? | ADR de compatibilidade, E2E multi-conta/dispositivo compartilhado, migração sem perda de dados; sem mudança silenciosa da regra atual. |
| 2 — P2 | Unificar consultas de capacidades entre `StudyShell` e `MemberLiveClasses` | Há solicitações redundantes que poderiam ser encapsuladas sem cache compartilhado entre contas? | Medir requests antes/depois; limpar o cache no logout/troca de identidade; testar flags ON/OFF. |
| 3 — P2 | Modularizar superfícies grandes de Arena/Teacher de acordo com fronteiras reais | Quais métodos mudam juntos e quais mudam independentemente? | Mapa de importações e histórico de co-change por método; teste de caracterização antes de extrair; sem renomear contratos nem quebrar Arena. |
| 4 — P2 | CSS/Design System (`arena-polish.css`, `globals.css`, módulos) | Que seletores/tokens são duplicações reais e quais são variantes intencionais? | Audit Figma A0–A4, acessibilidade, 320–1920 px, temas claro/escuro, comparação visual; sem refazer a interface por preferência estética. |
| 5 — P2 | Dashboard em escala e observabilidade | A correção batch do ADR-0056 continua adequada sob milhares de turmas e rede degradada? | Carga representativa, p95/p99 e contagem de requests antes/depois; nenhum número inventado; issue #36 reconciliada. |
| 6 — P3 | Desvincular testes frágeis do formato do código | Quais testes falham somente por troca de texto ou implementação interna? | Migrar caso a caso para acessibilidade, comportamento e contratos observáveis, mantendo proteção contra regressão. |

**Regras de execução:** fatias pequenas em PRs independentes; regressões Java/TypeScript/Chromium/WebKit; APIs/migrations exigem gate próprio; nenhuma alteração de identidade, progresso, XP, autenticação, CSP ou retenção por conveniência de refatoração. Para cada fatia registrar before/after e rollback.
