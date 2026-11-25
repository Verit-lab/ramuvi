# v0.12.7 — Release candidate (Architecture & Quality)

**Classificação:** `v0.12.7-rc.1` proposta (tag só após merge autorizado). Metadados = `0.12.7` (ADR-0079).
**Parecer técnico:** ver §6.
**Não realizado (sem autorização A4):** merge na `main`, tag, GitHub Release, deploy na VPS, alteração de dados reais.

## 1. Checkpoint

| Campo | Valor |
| --- | --- |
| Release | v0.12.7 — Architecture & Quality |
| Incremento atual | I11 (validação e revisão independente) |
| Branch | `integration/v0127-architecture-quality` |
| Baseline | `e770ec6` |
| Estado da working tree | limpa, exceto `frontend/AGENTS.md` (não rastreado, preservado) |
| Próxima ação | CI oficial 4/4 na PR #180; aceite humano; merge/tag/deploy só com autorização A4 |

## 2. Commits

Ver `git log e770ec6..HEAD`; mapeamento por incremento em [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## 3. Evidências de validação

Ambiente: Compose isolado `ramuvi-v0127` (PostgreSQL 17, backend, frontend; portas 3127/8127/55127), Playwright 1.62.1 (imagem fixada), Java 21, Node 22. Somente dados sintéticos; nenhuma VPS tocada.

| Gate | SHA | Resultado |
| --- | --- | --- |
| `mvn -B -ntp verify` | backend idêntico a `9fe08c2`…`HEAD` | **BUILD SUCCESS** — 234 unitários (baseline 231), 271 integração (baseline 270), 0 falhas |
| `npm test` / typecheck / format / build | `fd35ab2` | **551/551** (baseline 537) / OK / OK / OK |
| `npm run lint` | `fd35ab2` | 0 erros, **91** avisos (baseline 102) |
| `npm audit --omit=dev --audit-level=high` | `fd35ab2` | 0 vulnerabilidades |
| Testes de scripts de release | `981ec85` | 54/54; `verify-v0.12.7-contract.sh` OK |
| Smoke (rotas §25, health, csrf, API anônima 401, containers não-root) | `9fe08c2` | OK; health `version=0.12.7`, `buildSha` = SHA da imagem; `<meta name="ramuvi-build">` igual |
| E2E Chromium (seleção CI), 1ª execução | `9fe08c2` | 196 passed, 2 skipped, **1 flaky** — contagem de capacidades = 2 (lacuna real de temporização; corrigida em `fd35ab2`) |
| E2E focados (`learner-stabilization`, `verified-journey-i3`) ×3 | `fd35ab2` | **66/66** |
| E2E Chromium (seleção CI) | `fd35ab2` | **197 passed, 2 skipped, 0 flaky** (5,0 min) |
| E2E WebKit mobile (seleção CI) | `fd35ab2` | **22/22** |
| CI oficial PR #180 | `fd35ab2` | Backend ✅, Frontend ✅; E2E em execução no momento do registro |

**Não executado:** zoom 200% real, leitores de tela, dispositivos físicos, dois projetores físicos, Figma/Notion, medição de latência p50/p95 e bundle antes/depois em ambiente comparável.

## 4. Achados da revisão independente

Contexto separado, sobre `e770ec6..981ec85`: **0 P0, 0 P1, 0 P2**; 6 P3.

| Achado (P3) | Resultado |
| --- | --- |
| Projetor aceitava qualquer verificação se o palco não tivesse `sourceId` | **Corrigido** `981ec85` |
| Checagem de migration aditiva não via instruções encadeadas/quebradas, `rename`, troca de tipo | **Corrigido** `981ec85` (por instrução; 13 casos testados) |
| ADR-0079 descrevia imprecisamente o alcance de `RAMUVI_CONTRACT_HEIR` e o custo da próxima release | **Corrigido** `981ec85` |
| Preparar nova verificação limpa o resultado revelado anterior no projetor | **Aceito** (exibição; sem vazamento) |
| Requisição de capacidades iniciada antes de login/logout pode servir valor antigo até a próxima montagem | **Aceito** (flags globais; mitigado por `fd35ab2`) |
| Sem teste de integração de handshake WebSocket real com professor | **Aceito**; coberto por E2E do professor (Arena ao vivo) |

## 5. Riscos residuais

| ID | Risco | Destino |
| --- | --- | --- |
| RR-1 | Âncoras backend × Biblioteca divergem (F-08) | 1º incremento da v0.13 |
| RR-2 | Leitor offline sem paridade (F-09); lista offline compartilhada (F-10); expiração por relógio local (F-11) | v0.13 / decisão de UX |
| RR-3 | 91 avisos de lint classificados | por componente, com mudança funcional |
| RR-4 | PRs Dependabot (majors Tika 4, ESLint 10) | análise própria |
| RR-5 | Formativo no projetor sem piloto com projetor físico | gate `formative_check_projector_pilot_two_projectors_reconnect` |

## 6. Publicação e parecer

- **Impacto:** backend e frontend. Schema **inalterado** (V75); sem variáveis novas; `build-info` passa a ser gerado no build Maven.
- **Deploy (quando autorizado):** backup verificado (SHA-256) pelo runbook; construir as duas imagens a partir do SHA do merge com `RAMUVI_BUILD_SHA`; preservar as imagens anteriores com tag de rollback; atualizar backend e depois frontend; PostgreSQL não reinicia.
- **Smoke:** rotas mínimas = 200; API protegida anônima = 401; `/api/health/ready` com `version=0.12.7` e `buildSha` = SHA do merge; `<meta name="ramuvi-build">` igual; Arena: Quiz → Formativo aparece no projetor sem gabarito antes de revelar.
- **Rollback:** imagens anteriores (sem dados a restaurar; o campo novo do snapshot é aditivo).

**Parecer: GO_CONDITIONAL** — gates técnicos locais aprovados, sem P0/P1/P2 abertos; condicionado a (1) CI oficial 4/4 no SHA da PR, (2) aceite humano (piloto do Formativo no projetor, isolamento em navegador compartilhado), (3) autorização explícita de merge, tag `v0.12.7-rc.1` e deploy. Fechamento técnico ≠ aceite humano ≠ autorização de merge/deploy ≠ publicação estável (template v0.12.7 inicia NO-GO).
