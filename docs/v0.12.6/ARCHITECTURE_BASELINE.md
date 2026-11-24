# v0.12.6 — Baseline arquitetural

Baseline `a4fd022` (24/11/2026). Medições feitas com `wc -l`, `grep` e execução local; sem métricas inferidas.

## Fluxo de navegação do professor (Arena ao vivo)

```text
ArenaView (estado da sessão, ~1.717 linhas)
├── useArenaToolState      activeDynamic ∈ {runbook, draw, quiz, learning-check, poll, wordcloud, buzzer, boss}
│                          activeTool    ∈ {attendance, timer, groups, ranking, score, null}
├── ArenaLiveShell
│   ├── ArenaSidebar  ← arena-navigation.ts (fonte única desktop + mobile)
│   └── ArenaSessionHeader (projetor, tempo, encerrar)
├── painel da dinâmica ativa: QuizPanel | LearningCheckPanel | PollPanel | WordCloudPanel | blocos inline (Buzzer, Boss, Sorteio)
└── ArenaToolDrawer por ferramenta (timer, groups, attendance, ranking, score)
```

- **Contrato visual comum já existente:** `components/arena/dynamics/DynamicHeader.tsx`, usado por Quiz, Verificação, Enquete, Nuvem, Sorteio, Buzzer e Boss.
- **Realtime do professor:** `useArenaRealtime` (estado de cada dinâmica via eventos `*_STATE`).
- **Projetor:** `ProjectorView` lê o snapshot público e `/ws/projector`; decide o conteúdo pelo `liveStage.primary.type`.

## Backend por domínio

| Pacote | Agregado | Persistência | Observação |
| --- | --- | --- | --- |
| `quiz` | `QuizRound`, `ParticipantAnswer` | Flyway (legado) | Autoridade do Quiz |
| `interaction` | `InteractionDefinition`, `InteractionRun`, `InteractionResponse`, `InteractionEvaluation` | Learning Core (ADR-0047) | Verificação usa diretamente; Quiz/Poll/Nuvem apenas em shadow (OFF) |
| `poll`, `wordcloud` | rounds + votos/submissões | legado | |
| `realtime` | `BuzzerRound`, `BuzzerPress` | V6 com constraints únicas | |
| `draw` | `DrawAttempt`, `DrawAttemptScoreLink` | | XP opcional idempotente |
| `scoring` | `ScoreEvent` | ledger único | idempotência ADR-0066, reversão ADR-0057 |
| `ranking` | consulta derivada | sem tabela própria de pontos | |
| `stage` | `LiveStage` | ativação por tipo e audiência | ADR-0027/0029 |

## Medidas de baseline relevantes à release

| Medida | Valor | Como |
| --- | --- | --- |
| Entradas na navegação da Arena | 15 (2 Aula + 7 Dinâmicas + 5 Ferramentas + 1 Acompanhamento) | `arena-navigation.ts` + `ArenaLiveChrome.tsx` |
| Grupos na navegação | 5 (Aula, Dinâmicas, Ferramentas, Acompanhamento, Sessão/conta no mobile) | idem |
| Cópias da regra status→fase | 7 funções em 5 arquivos (Quiz ×2, Enquete ×2, Nuvem ×2, Verificação ×1, com rótulo divergente) | `grep` |
| Tipos de palco sem renderização no projetor | 1 (`LEARNING_CHECK`) | `LiveStageType` × `ProjectorView` |
| Testes unitários frontend | 524 | `npm test` em `a4fd022` |

Resultados da suíte E2E de baseline: ver [RELEASE_CANDIDATE.md](RELEASE_CANDIDATE.md#baseline-e2e).
