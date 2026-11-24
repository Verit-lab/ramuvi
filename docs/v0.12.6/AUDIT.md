# Ramuvi v0.12.6 — Arena Consolidation · I0 Auditoria

**Data:** 24/11/2026 · **Modo:** `audit` → `refactor` (A2/A3 autorizados; A4 — merge, VPS, dados — **não** autorizado)
**Baseline:** `origin/main` = `a4fd022` (merge da PR #178), confirmada por `git fetch` + `git log -5 origin/main`.
**Árvore local:** limpa, exceto `frontend/AGENTS.md` não rastreado (gerado pelo `next dev`; não incluído nem removido).

> Convenção: **[F]** fato verificado no código/execução · **[I]** inferência · **[H]** hipótese · **[?]** desconhecido.

## 1. Fontes consultadas e divergências

| Fonte | Situação | Observação |
| --- | --- | --- |
| Código `Verit-lab/ramuvi@a4fd022` | Lido | Fonte de verdade da implementação |
| ADR-0007, 0023, 0027, 0029, 0033–0038, 0046–0051, 0057, 0066, 0078 | Lidas (as relevantes à Arena) | Contratos vigentes; nenhuma é contrariada por esta release |
| `docs/v0.12/V012_SCOPE_TRIAGE_REGISTER.md` | Lido | D01 (Quiz+LC) e D02 (Votação) = **12-DISC**; E14 (shadow) exige equivalência/rollback |
| Notion — auditoria v0.12 (41af…) | Lido | Fluxo **Conduzir**: "uma entrada única de rodada na Arena; **D01 e D02 só na interface**" |
| Notion — plano técnico v0.12.4 (422f…) | Lido | Padrão operacional de deploy/backup/rollback; último deploy registrado = rc.2 `e4afb75` |
| Notion — registro canônico de produto (403f…) | **Não acessível** (404 para a integração) | Decisões desse registro não foram verificadas nesta execução |
| Figma | **Não consultado** | Nenhuma alteração visual global; apenas reorganização dentro do Design System existente |
| Skill `architecture-evolution` | Local em `~/.agents/skills/architecture-evolution` (v0.2.0) | Aplicada: gates G0–G5; `find-skills` não disponível no ambiente |

**Divergências registradas:**

1. **[F]** O pedido afirma que a v0.12.5 está implantada. A API pública de produção responde `buildSha=447848c` (commit da PR #176), não `a4fd022`; o SHA do frontend não é observável publicamente. O Notion registra como último deploy a `v0.12.4-rc.2` (`e4afb75`). **Não é possível afirmar que a v0.12.5 completa (PR #177/#178) está em produção.**
2. **[F]** Metadados da aplicação (`pom.xml`, `package.json`, `package-lock.json`) = `0.12.3`; tags publicadas chegam a `v0.12.4-rc.2`; não há tag `v0.12.5*`. Ver §6.
3. **[F]** O Notion (16/11) ainda cita repositório `wesscosta/arena-dev` em links antigos do repo; já registrado como pendência anterior.

## 2. Inventário resumido

Detalhe completo por funcionalidade em [FUNCTIONAL_MATRIX.md](FUNCTIONAL_MATRIX.md); arquitetura em [ARCHITECTURE_BASELINE.md](ARCHITECTURE_BASELINE.md).

- **Navegação [F]:** uma única fonte (`components/arena/live/arena-navigation.ts`) alimenta desktop e mobile via `ArenaSidebar`. Hoje: grupo AULA (material + roteiro), **7 dinâmicas**, **5 ferramentas**, ACOMPANHAMENTO (evidências) = **15 entradas**.
- **Palco [F]:** `LiveStageType` = IDLE, DRAW, SLIDE, QUESTION, QUIZ, LEARNING_CHECK, WORD_CLOUD, POLL, BUZZER, BOSS_BATTLE, TIMER, MATERIAL.
- **Ledger de XP [F]:** `ScoreEvent` é a única contabilidade (ADR-0037). Fontes efetivamente emitidas: `QUIZ` (no lock), `ARENA` (resultado do sorteio), `MANUAL` (pontuação rápida), `ACTIVITY`. `BUZZER` e `BOSS` existem no enum mas **não são emitidos** por nenhum serviço atual — mantidos por compatibilidade com registros históricos.

## 3. Achados

Ordenados por consequência. Gravidade P0–P3; confiança A (alta) / M (média).

| ID | Grav. | Conf. | Achado | Evidência | Decisão |
| --- | --- | --- | --- | --- | --- |
| A-01 | P1 | A | **Duas entradas aparentemente equivalentes** ("Quiz" e "Verificar aprendizagem") para tarefas com finalidades pedagógicas distintas, sem explicar a diferença no ponto de escolha | `arena-navigation.ts`; `QuizPanel` (questões da Atividade, XP no lock, ADR-0037) vs `LearningCheckPanel` (pergunta autoral ligada a `LearningTarget`, gera `LearningEvidence`, sem XP, `InteractionRun`) | **I2:** uma entrada "Quiz" com modalidades *Competitivo* e *Formativo*; domínios intactos (D12-DYN-01) |
| A-02 | P1 | A | **Verificar aprendizagem não aparece no projetor.** O backend ativa `LEARNING_CHECK` com audiência `BOTH`, mas `ProjectorView` não renderiza esse tipo e cai em "Aguardando próxima dinâmica"; se havia material projetado, ele é substituído pelo placeholder | `LiveStageService.showLearningCheck` (`LiveStageAudience.BOTH`); `ProjectorView.tsx` sem ramo `LEARNING_CHECK`; snapshot público do projetor não contém estado da verificação | **Documentado + mitigado na UI** (aviso explícito na modalidade Formativo). Correção exige contrato público aditivo do projetor (snapshot + evento) → proposto para v0.12.7, fora do limite "não alterar contratos para reorganização visual" |
| A-03 | P2 | A | **Regra de fase do ciclo duplicada** entre painel do professor e projetor (mesma tabela status→PREPARAR/AO VIVO/RESULTADO/ENCERRADO copiada em `QuizPanel`/`PollPanel`/`WordCloudPanel` e `ProjectorView`; Boss também inline no `ArenaView`) | `QuizPanel.tsx:34`, `PollPanel.tsx:30`, `WordCloudPanel.tsx:34`, `ProjectorView.tsx:57–83`, `ArenaView.tsx:803` | **I6:** extrair `lib/interaction-lifecycle.ts` (função pura por domínio), sem componente universal. *Correção durante o I6:* a Verificação **não** é duplicata — seus rótulos são deliberadamente mais granulares (PREPARADA, RESPOSTAS BLOQUEADAS, CORREÇÃO REVELADA) e "ENCERRADA" concorda com "verificação"; fica fora da extração |
| A-04 | P2 | A | **Agrupamento DINÂMICAS × FERRAMENTAS não reflete a função pedagógica**: Sorteio (condução) está entre dinâmicas; Boss (desafio) ao lado de Quiz; Ranking/Pontuação separados de Boss | `arena-navigation.ts` | **I1/I4/I5:** grupos Conteúdo · Interações · Gamificação · Condução, na mesma fonte canônica |
| A-05 | P2 | M | "Votação" nomeia uma interação sem gabarito que o produto descreve como enquete; termo diverge do vocabulário do Notion (D02) | `arena-navigation.ts`, `PollPanel.tsx`, `ProjectorView.tsx` | **I3:** renomear para **Enquete** nas superfícies do professor e do projetor; API/eventos (`POLL_*`) inalterados |
| A-06 | P3 | A | `ScoreSource.BUZZER` e `ScoreSource.BOSS` sem emissor | `grep ScoreSource.` | **Preservar** (dados históricos podem referenciá-los); registrar |
| A-07 | P3 | A | `ArenaView.tsx` com 1.717 linhas concentra estado e render de todas as dinâmicas | `wc -l` | **NO REFACTOR nesta release**: sem dor de mudança demonstrada no escopo; I2 adiciona componente pequeno sem crescer o arquivo |

**Verificados sem achado:**

- **Buzzer [F]:** `press()` serializa pela linha da rodada aberta (`@Lock(PESSIMISTIC_WRITE)` em `findFirstBySessionIdAndStatusOrderByOpenedAtDesc`); duplicata retorna estado sem nova linha; constraints `uk_buzzer_press_round_participant` e `uk_buzzer_press_round_position`. Coberto por `RealtimeConcurrencyIT` (duplicada → 1 registro; 4 simultâneos → posições 1..4) e por publicação apenas após commit.
- **Pontuação manual [F]:** idempotência por chave (ADR-0066), reversão como novo evento (ADR-0057).
- **Quiz [F]:** gabarito avaliado no lock, `ScoreEvent` na mesma transação, idempotente (ADR-0037); shadow para `InteractionRun` existe (`QuizInteractionShadowService`) com flags **OFF por padrão** e `InteractionCutoverGateService` que mantém o legado como autoridade.

## 4. Hipóteses do pedido refutadas ou ajustadas

| Hipótese | Resultado | Justificativa |
| --- | --- | --- |
| Fundir domínio Quiz ↔ Verificar aprendizagem | **Refutada nesta release** | Sem shadow ativo nem relatório de equivalência; XP ≠ Evidence (ADR-0049); D12-DYN-01 exige equivalência + rollback. Consolidação **somente de experiência** |
| Nuvem como "Respostas abertas" genérica | **Ajustada** | Mantido domínio `WordCloudRound`; descrição deixa claro que é coleta de respostas abertas exibida como nuvem. Sem novo sistema genérico |
| "Timer" → "Cronômetro" | **Não aplicada** | Termo consolidado em professor, aluno, projetor, testes e histórico; renomear só a navegação criaria inconsistência sem ganho pedagógico |
| Componente universal de ciclo de interação | **Refutada** | `DynamicHeader` já é o contrato visual comum de todas as dinâmicas; a duplicação real é só a regra de fase (A-03) |
| Fundir Ranking e Pontuação | **Refutada** | Domínios distintos (visualização opcional × operação autorizada no ledger); apenas aproximação na navegação |

## 5. Segurança e integridade (revisão focada no escopo)

- Nenhuma mudança de autenticação, autorização, CSRF, WebSocket, schema ou pontuação nesta release (I1–I6 são frontend + documentação). **[F]**
- Gabarito: o Quiz expõe `correctAnswer` somente após reveal (ADR-0036); a Verificação expõe `correctOptionKey` somente com `resultsVisiblePublicly`. A reorganização não altera essas condições.
- Frontend não é autoridade: a troca de modalidade apenas escolhe qual painel existente é exibido; estado e transições continuam nos endpoints existentes.

## 6. Versionamento

**[F]** `check-metadata.sh` exige versões iguais em pom/package/lock; `verify-v0.10-contract.sh` (executado na CI) só aceita `0.10.0`, `0.11.x` e `0.12.0–0.12.3`; `release-gate.sh` só sabe validar estável até `0.12.3`; `v011-readiness.py --expected-version` aceita até `0.12.3`.

**Decisão:** manter metadados em `0.12.3` nesta release e classificar a entrega como **release candidate** (`v0.12.6-rc.1`, a criar apenas após merge autorizado). Elevar a versão exige um contrato `verify-v0.12.6-contract.sh` e extensão aditiva dos verificadores — trabalho de governança proposto para a v0.12.7 (*Architecture & Quality*). Nenhum gate foi enfraquecido.
