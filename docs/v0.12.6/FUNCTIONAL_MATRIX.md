# v0.12.6 — Matriz funcional da Arena

Baseline `a4fd022`. Colunas resumidas; caminhos relativos a `backend/src/main/java/br/com/arenadev/` (Java) e `frontend/` (TS). "Projetor" e "Aluno" indicam o que cada superfície renderiza hoje **[F]**.

## Dinâmicas

| Funcionalidade | Finalidade pedagógica | Professor (componente) | Aluno | Projetor | Backend / endpoints | Estado | XP / evidência | Testes | Classificação | Decisão v0.12.6 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Quiz** | Checagem objetiva com questões preparadas na Atividade; competição leve | `QuizPanel` | `StudentJoinFlow` (QUIZ) | Sim (distribuição; gabarito só após reveal) | `quiz/*` · `/api/sessions/{id}/quiz` + open/lock/reveal/close; resposta `/api/join/{code}/quiz/{round}/answer` | READY→OPEN→LOCKED→REVEALED→CLOSED (ADR-0034) | `ScoreEvent(QUIZ, QUESTION)` no lock (ADR-0037) | `QuizIT`, `QuizJoinIT`, `QuizScoringIT`, `quiz-*.test.ts`, E2E críticos | **Consolidar na interface** | Entrada única "Quiz", modalidade **Competitivo** |
| **Verificar aprendizagem** | Verificação formativa ligada a um objetivo (`LearningTarget`), confiança, repetição, Peer Instruction | `LearningCheckPanel` | `StudentJoinFlow` (LEARNING_CHECK) | **Não renderiza** (placeholder) — A-02 | `interaction/*` · `/learning-checks` + open/lock/evaluate/reveal/close/repeat; join `/learning-check` | `InteractionRun` CREATED/ACTIVE/CLOSED + flags | `LearningEvidence`, **sem XP** (ADR-0049/0050) | `interaction/*IT`, `learning-check-*.test.ts`, E2E "gera Evidence sem XP" | **Consolidar na interface** | Mesma entrada "Quiz", modalidade **Formativo**; aviso honesto sobre o projetor |
| **Votação → Enquete** | Opinião/escolha sem gabarito | `PollPanel` | `StudentJoinFlow` (POLL) | Sim | `poll/*` · `/poll` + reveal/close | OPEN→REVEALED→CLOSED | Nenhum | `PollIT`, `poll-api.test.ts` | **Reclassificar** (nome) | Rótulo **Enquete** no professor e no projetor; API `POLL_*` inalterada |
| **Nuvem de Palavras** | Coleta de respostas abertas curtas agregadas | `WordCloudPanel` | `StudentJoinFlow` (WORD_CLOUD) | Sim | `wordcloud/*` · `/word-cloud` + reveal/close | COLLECTING→REVEALED→CLOSED | Nenhum | `WordCloudIT`, `word-cloud-*.test.ts` | **Preservar** (agrupada em Interações) | Descrição explicita "respostas abertas"; domínio e moderação intactos |
| **Buzzer** | Interação rápida por velocidade | bloco em `ArenaView` | `StudentJoinFlow` (BUZZER) | Sim | `realtime/Buzzer*` · `/buzzer/open|close`; press via WebSocket | OPEN/CLOSED | Nenhum automático | `RealtimeConcurrencyIT` (duplicata, simultaneidade, after-commit) | **Preservar** | Em Interações |
| **Boss Battle** | Desafio coletivo gamificado | bloco em `ArenaView` | `StudentJoinFlow` (BOSS_BATTLE) | Sim | `dynamic/Mechanics*` · `/mechanics/boss`, `/boss/damage` | sem boss → ativo → derrotado | Nenhum automático | `arena-shell.spec.ts` | **Reclassificar** (grupo) | Em Gamificação |
| **Sorteio** | Seleção justa de participante (condução) | `ParticipantSelectionExperience`, `useDrawSession` | (DRAW) | Sim | `draw/*` · `/draw-attempts`, resolve, policy, next-round | tentativa → CONFIRMED/PASSED/VOIDED | `ScoreEvent(ARENA)` opcional no resultado, idempotente | `draw/*` IT, E2E | **Reclassificar** | Em Condução |

## Ferramentas

| Ferramenta | Finalidade | Componente | Backend | Classificação | Decisão |
| --- | --- | --- | --- | --- | --- |
| Presença e acesso | Quem participa; código/QR; dispositivos | drawer em `ArenaView`, `SessionAccessCard` | `session/*` | Preservar | Em Condução |
| Timer | Ritmo da atividade; overlay no projetor | `TimerPanel` | `timer/*` | Preservar | Em Condução; nome mantido (ver AUDIT §4) |
| Organizar turma | Grupos manuais/automáticos | drawer em `ArenaView` | `/mechanics/groups` | Preservar | Em Condução |
| Ranking | Visualização opcional de desempenho, anonimizável | `RankingPanel` | `ranking/*` | Manter independente | Em Gamificação |
| Pontuação rápida | Lançamento autorizado no ledger | drawer em `ArenaView` (`useArenaScoring`) | `scoring/*` (idempotente, reversível) | Manter independente | Em Gamificação, ao lado de Ranking |
| Apresentar material | Leitura sincronizada | `ArenaContextualMaterial` | `learning/presentation`, ADR-0078 | Preservar | Grupo Conteúdo (antes "AULA") |
| Roteiro da aula | Sequência preparada (Live Flow) | `LiveFlowConductor` | `/mechanics/arena/flow*` | Preservar | Grupo Conteúdo |
| Evidências (acompanhamento) | Visão docente da sessão | `TeacherLearningOverview` | `learning/overview` | Preservar | Inalterado |

## Subordinadas investigadas

| Item | Onde | Situação |
| --- | --- | --- |
| Peer Instruction | `LearningCheckPanel` → `onOpenGroups`, `learning/loop` (ADR-0054) | Preservada dentro da modalidade Formativo |
| Clínica do Erro | `learning/clinic` (ADR-0055) | Fora da navegação da Arena; inalterada |
| Confiança do aluno | `learning/confidence` (ADR-0060) | Preservada na Verificação |
| Shadow Learning Core | `interaction/*Shadow*`, `InteractionCutoverGateService` | Flags OFF; legado é autoridade; nenhuma alteração |
