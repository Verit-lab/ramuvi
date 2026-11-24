# v0.12.6 — Release candidate (Arena Consolidation)

**Classificação:** `v0.12.6-rc.1` proposta (pré-release). Metadados permanecem `0.12.3` — ver [AUDIT.md §6](AUDIT.md#6-versionamento).
**Parecer técnico:** **GO_CONDITIONAL** — ver §6.
**Não realizado nesta execução (sem autorização A4):** merge na `main`, tag, GitHub Release, deploy na VPS.

## 1. Checkpoint

| Campo | Valor |
| --- | --- |
| Incremento | I7 concluído localmente; aguardando CI oficial da PR e aceite humano |
| Branch | `integration/v0126-arena-consolidation` (worktree `../arena-dev-v0126`) |
| Baseline | `a4fd022` (`origin/main`) |
| Próxima ação | CI 4/4 na PR; revisão humana; merge e deploy só com autorização explícita |
| Bloqueios | nenhum técnico |
| Riscos | ver §5 |

## 2. Commits

| Fatia | Branch | Commit |
| --- | --- | --- |
| I0 | integração | `034f2ef` docs(arena): audit, baseline, acceptance |
| I1/I4/I5 | `feat/v0126-arena-navigation` | `bed0284` refactor(arena): group live navigation by pedagogical purpose |
| I2 | `feat/v0126-quiz-consolidation` | `feat(arena): unify teacher quiz entry…` |
| I3 | `feat/v0126-poll-responses` | `feat(arena): rename Votação to Enquete…` |
| I6 | `refactor/v0126-interaction-flow` | `refactor(arena): share interaction phase mapping…` |
| Revisão independente | `fix/v0126-review-findings` | `1ba5651` fix(arena): keep or restore the running Quiz mode; test 320–1920 |
| Homologação visual | `fix/v0126-quiz-switch-mobile` | fix(arena): never truncate Quiz mode descriptions |

Ajuste de planejamento: as fatias `refactor/v0126-arena-tools` e `refactor/v0126-score-ranking` não foram criadas (sem refatoração justificada — AUDIT §3–4); os testes de regressão entraram junto às fatias que os motivaram, em vez de `test/v0126-regression`.

## 3. Evidências de validação

Ambiente: stack Compose isolado `ramuvi-v0126` (PostgreSQL 17, backend, frontend; portas 3126/8126/55126), Playwright local 1.62.1, Java 21, Node 22. Nenhum dado real.

### Baseline E2E

| Execução | SHA | Resultado |
| --- | --- | --- |
| Chromium (seleção do CI) | `a4fd022` | **196 passed, 2 skipped, 0 failed** (4,9 min) |

### Release candidate

| Gate | SHA | Resultado |
| --- | --- | --- |
| `mvn -B -ntp verify` | `3e17ba4` (backend idêntico ao final) | **BUILD SUCCESS** — 231 unitários, 270 integração (Testcontainers PostgreSQL 17), 0 falhas |
| `npm test` | final | **537/537** (baseline 524) |
| `npm run typecheck` / `build` / `format:check` | final | OK / OK / OK |
| `npm run lint` | final | 0 erros, **102 avisos = baseline** (nenhum novo) |
| `npm audit --omit=dev --audit-level=high` | final | 0 vulnerabilidades |
| E2E Chromium (seleção do CI) | `0ab9713` | **196 passed, 2 skipped, 0 failed** (5,0 min) — inclui varredura 320/390/430/768/1024/1280/1440/1920 px |
| E2E WebKit mobile (seleção do CI) | `0ab9713` | **21/21** |
| E2E após ajuste mobile (arena-shell, WCAG AA + AAA de contraste, fluxos críticos) | final | **52/52** |
| Auditoria independente (contexto separado) | `3e17ba4` | 0 P0, 0 P1 de código; P1 de documentação e P2 corrigidos (§4) |

Cobertura funcional exercida pelos E2E: ingresso professor/aluno, Quiz (competitivo, XP, reveal), Verificar aprendizagem (Evidence sem XP, reconexão), Enquete, Nuvem, Sorteio (incl. reconciliação após perda de resposta), Buzzer, Boss, Ranking, Pontuação rápida, Timer, material e retomada, projetor imersivo (v0.12.5), encerramento, privacidade, WCAG.

**Não executado:** zoom 200% real de navegador (aproximado pelas larguras 390–768 px), dispositivos físicos, dois projetores físicos, Figma.

## 4. Achados da auditoria independente

| # | Grav. | Achado | Resultado |
| --- | --- | --- | --- |
| 1–3 | P1 (docs) | Docs prometiam Verificação no módulo de fase, "radiogroup" e checkpoint desatualizado | **Corrigido** |
| 5 | P2 | Re-selecionar "Quiz" no modo Formativo voltava ao Competitivo em silêncio | **Corrigido** (`quizEntryMode`, testado) |
| 6 | P2 | Rodada da outra modalidade pouco visível; abrir Quiz sempre no Competitivo | **Corrigido** (marcador destacado; abre no Formativo se só ele está ativo) |
| 7 | P2 | "Votação" ainda visível: histórico persistido, mensagens do backend (`PollService`, `ActivityStepService`), etapas já salvas, página de privacidade | Privacidade **corrigida**; backend e dados persistidos **mantidos** (fora do escopo frontend; registro histórico) — residual R-3 |
| 4 | P2 | `Tabs` do DS sem `tabpanel`/`aria-controls` | **Residual** R-4 (componente global; corrigir no DS na v0.12.7) |
| 8 | P2 | Glifo do cabeçalho Formativo difere do glifo da entrada Quiz | **Aceito**: a modalidade preserva identidade própria; documentado no spec |
| 9 | P3 | `useArenaToolState` importava tipos do chrome | **Corrigido** |
| 10 | P3 | Espaçamento entre modalidades não verificado | **Verificado** por captura; truncamento encontrado e **corrigido** |

## 5. Riscos residuais

| ID | Risco | Mitigação / destino |
| --- | --- | --- |
| R-1 | Verificar aprendizagem não é exibida no projetor (A-02) | Aviso explícito na modalidade; contrato público aditivo proposto para v0.12.7 |
| R-2 | Produção reporta backend `447848c`; estado real do frontend implantado não verificado | Confirmar em `/opt/ramuvi/CURRENT_DEPLOYMENT.txt` antes do deploy |
| R-3 | Textos "Votação" gerados pelo backend e em dados persistidos | Ajuste de mensagens no backend em release futura; histórico permanece |
| R-4 | `Tabs` do Design System sem `tabpanel` | Correção no componente global (afeta outras telas) |
| R-5 | Metadados `0.12.3` × tags `v0.12.4-rc.*`/`v0.12.6-rc.1` | Contrato de verificação v0.12.6 na v0.12.7, sem afrouxar gates |
| R-6 | Professores habituados a "Verificar aprendizagem" na navegação | Atalho em Evidências preservado; modalidade nomeada "Formativo · Verificar aprendizagem" |

## 6. Publicação (quando autorizada)

- **Impacto:** somente frontend. Backend, schema (Flyway V75), API, WebSocket, pontuação e autorização **inalterados**.
- **Deploy:** seguir o padrão do runbook vigente — backup verificado (SHA-256) por política, reconstruir **apenas** a imagem do frontend a partir do SHA do merge, preservar a imagem anterior com tag de rollback, sem reiniciar backend/PostgreSQL.
- **Rollback:** retornar a imagem anterior do frontend (ou revert do merge). Sem dados a restaurar.
- **Smoke:** `/`, `/teach`, `/learn`, `/projector`, `/api/health/ready` = 200; APIs protegidas sem sessão = 401; na Arena: grupos visíveis, Quiz → Competitivo/Formativo, Enquete, projetor com material e retomada.
- **Homologação operacional pendente:** aula piloto com projetor real e aceite do professor.

**Parecer: GO_CONDITIONAL** — gates técnicos locais aprovados e sem P0/P1 abertos; condicionado a (1) CI oficial 4/4 no SHA da PR, (2) aceite humano da nova navegação e da modalidade Formativo sem projetor (R-1), (3) autorização explícita para merge e deploy.
