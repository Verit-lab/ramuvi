# Ramuvi v0.12.3 — estabilização, isolamento de identidade e diagnóstico E0–E2

**Base inicial:** `main` no merge `87faaa516d5677fa151b103ab148313cc19040ca` (PR #160); CI pós-merge `44985961168` aprovada. **Produto:** sem novas funcionalidades pedagógicas, mudanças de schema ou redesign amplo. A landing refatorada da PR #160 integra o histórico da release, mas foi implementada antes deste pacote.

## Decisões de escopo e limites

- **I0, baseline:** inventário reproduzível em `scripts/engineering/inventory-v0123.py` e `INVENTORY.md`. Linha de base v0.12.2 com 4 jobs CI aprovados, mas deploy/GO operacional **pendente**, issue #159. A v0.12.3 não encerra essa pendência automaticamente.
- **I1, estabilização prioritária:** resolver o risco P1 de contaminação de aulas da conta OIDC por `X-Study-Token` persistido no mesmo navegador (issue #145). Não invalidar ou apagar indiscriminadamente os tokens legados; convidados continuam no fluxo explícito `/join`.
- **I2, auditoria:** abordagem `untangle-codebase`: *should these pieces change together?*; classificar **hidden links**, **needless links**, **surplus** e casos especiais, confrontando com SOLID/DRY/KISS/YAGNI, DDD e testes de caracterização. Fonte de método: `caldoai/skills`, `skills/untangle-codebase/SKILL.md`; a instrução original de refatorar tudo sem limite **não** é adotada para um produto com dados e sessões reais.
- **I3, mudanças equivalentes/seguras:** remover o caminho redundante de descoberta de sessões legadas na Home autenticada; separar o ingresso de conta do ingresso de convidado em `/learn/live`, sem alterar API, banco, matrícula nem acesso ao runtime.
- **I4, próximo ciclo:** plano de refatoração por fatias em `../v0.12.4/REFACTOR_BACKLOG.md`.
- **I5, validação:** regressão, TypeScript, build, CI de backend/frontend e E2E Chromium/WebKit. Dispositivos físicos, integração OIDC real, restore e publicação permanecem gates externos; não inferir GO de testes simulados.


**Limite da execução da skill:** a worktree local `ai-skills-public/skills` consultada estava vazia. Portanto, o diagnóstico foi feito com a metodologia verificada na fonte pública, leitura de código, histórico Git, testes e o inventário reproduzível, **não** por execução de uma skill personalizada instalada ou por varredura semântica exaustiva de todos os métodos.

## Auditoria E1: achados e decisões

| ID/prioridade | Evidência verificável | Categoria Untangle | Decisão | Prova/aceite |
|---|---|---|---|---|
| SEC-01 **P1 confirmado no código de base** | `frontend/app/learn/page.tsx` chamava `fetchAllStudyLiveSessions()` em sessão autenticada; `frontend/lib/study-api.ts` usa tokens `arena-dev-device:*` do navegador. `MemberLiveClasses` já consultava a matrícula OIDC separadamente. | Ligação oculta entre contas e dispositivo; dois fluxos de aula em uma mesma Home | **Corrigir na v0.12.3**. Home autenticada usa apenas `MemberLiveClasses`, sem requisição legada. | E2E troca de conta com token de outra turma, erro de API e recuperação; zero chamadas a `/api/learn/live`. |
| SEC-02 **P1 confirmado no código de base** | `frontend/app/learn/live/page.tsx` consultava `fetchAllStudyLiveSessions()` independentemente de haver conta, permitindo misturar identidade com claims locais. | Caso especial não modelado (conta vs. convidado) | **Corrigir na v0.12.3**. Verificar sessão antes de renderizar: conta usa `/api/student-account/live-sessions`; convidado sem conta usa fluxo legado; sessão revogada/indisponível ou endpoint OIDC 404 após conta já observada falha fechada. | E2E com conta verificada, flag OFF, sessão expirada, endpoint 404 após conta observada e convidado explícito. |
| UX-01 **P2** | `MemberLiveClasses` não distinguia flag OFF e lista vazia ao ser usado como página exclusiva. | Estado implícito | **Corrigir na v0.12.3**, mensagens de ausência de aulas ou ingresso não habilitado, sem alterar o comportamento discreto da Home. | E2E modo conta com lista e flag OFF. |
| TEST-01 **P2** | `frontend/tests/student-live-shell.test.ts` verificava regex do código legado, sem reproduzir o isolamento entre contas. | Teste vinculado à implementação | **Complementar na v0.12.3** com E2E funcional em Chromium/WebKit; manter teste estrutural mínimo como auxiliar. | Falha se a Home ou `/learn/live` voltarem a consultar credenciais do dispositivo no modo conta. |
| ARCH-01 **P2 candidato, não comprovado como defeito** | `frontend/lib/verified-study-api.ts` devolve `DEVICE` quando o endpoint OIDC de Jornadas retorna 404 com feature flag OFF. `verified-journey-i3.spec.ts` considera esse fallback contrato legado explícito. | Potencial ligação oculta de identidade e armazenamento | **Não alterar oportunisticamente.** Abrir decisão contratual própria: conta com flag OFF deve mostrar ausência/opt-in explícito, ou preservar legado? | ADR, testes de compatibilidade e UX de migração, sem vazamento entre contas. |
| ARCH-02 **P2 candidato** | `frontend/styles/arena-polish.css` 4.458 LOC, `frontend/app/globals.css` 2.911 LOC; grandes serviços de domínio Java listados no inventário. | Possível acoplamento ou excesso, ainda **não demonstrado** | **Auditar por método/requisito na v0.12.4**, não refatorar por contagem. | Evidência de mudanças coordenadas, regressão e revisão do Design System Figma antes de JSX/CSS. |
| PERF-01 **P2 para revalidação de escala** | Issue #36 continua aberta, mas `docs/v0.10/EXECUTION_STATUS.md` e ADR-0056 documentam correção anterior com API batch + cenário 350/340, e `DashboardBootstrapIT`/E2E. | Documentação e issue possivelmente desatualizadas | **Reconciliar issue com evidências atuais**, não alegar que a correção ainda falta nem inventar p95; medir p95 e comportamento WAN se houver dados/ambiente. | Reproduzir carga representativa e anexar traces, requests e latências; atualizar #36 após revisão. |
| OPS-01 **P1 operacional, externo a este diff** | Issue #159: `buildSha=unknown` em produção; SSH da VPS indisponível; backup, rollback e homologação real não atestados. | Operação sem vínculo claro código→implantação | **Manter NO-GO de produção** até cumprir gates; não alterar banco ou flags da v0.12.2. | SHA da imagem, backup/restauração, OIDC e Safari/Android físicos, aceite privado. |

## Fronteiras preservadas

- Identidade persistente e matrícula: somente backend OIDC autenticado decide aulas elegíveis. Endpoint read-only para listar, POST com CSRF para entrar.
- Convidado: `/join` por código, sem se passar por conta verificada; claims anteriores não são removidos nem utilizados automaticamente ao alternar de conta.
- Jornada, Biblioteca, XP, notificações, backend Spring, Flyway e contratos API: **sem mudança nesta fatia**.
- Feature flags da v0.12.2 continuam OFF por padrão e exigem rollout controlado.

## Evidências e critérios de saída

1. Rodar `python3 scripts/engineering/inventory-v0123.py` e comparar com `INVENTORY.md` (inventário, **não** laudo automático).
2. `cd frontend && npm ci && npm run lint && npm run typecheck && npm test && npm run build`.
3. Regressão E2E com sessão de conta A, token de dispositivo B, flag ON/OFF, sessão expirada, convidado sem conta, Chromium e WebKit.
4. CI GitHub `backend`, `frontend`, `Compose/E2E Chromium`, `E2E v0.12.2 Chromium/WebKit` todos verdes no mesmo SHA (incluindo `main` após merge).
5. Um PR pequeno, sem migration, sem mudança de contratos ou plano de refatoração generalizada. Rollback de código por revert do merge, sem tocar volumes; rollout operacional separado pela issue #159.
6. Homologação física/OIDC/backup/privacidade/produção fica **pendente e documentada**, nunca considerada aprovada implicitamente.

**DoD técnico não significa GO para a VPS.** A versão estável `v0.12.3` só pode ser criada após verificação das evidências exigidas pelo gate operacional e da origem da instalação; candidatas de release devem usar `-rc.N` e declarar limites.
