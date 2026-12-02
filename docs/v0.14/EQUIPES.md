# v0.14: equipes da aula e placar por equipe (ADR-0099)

Status: parte comum implementada atrás de `APP_SESSION_TEAMS_ENABLED=false`. A formação e a API de equipes aguardam a decisão sobre unificar equipes com os grupos da aula (ADR-0099, revisão 2).

## Decisões aplicadas

- Placar por equipes é o padrão (Wess, 02/12). Top 5 individual anônimo continua como opção, oculto por padrão.
- ADR-0099 aprovada com as recomendações (02/12):
  - mínimo de 2 membros para projetar uma equipe;
  - cópia da formação da aula anterior fica para depois do MVP;
  - `TEAMS` é o padrão só com a flag ligada e em aulas sem estado de placar gravado.

## O que esta fatia entrega

| Parte | Onde | Comportamento com a flag desligada |
|---|---|---|
| Migração V87 | `session_teams`, `session_team_members`, `score_events.team_id` | Tabelas vazias, coluna sempre nula |
| Entidades | `br.com.arenadev.team` (`SessionTeam`, `SessionTeamMember`, `TeamIdentity`) | Sem uso |
| Instantâneo no ledger | `ScoreEventService.build()` grava a equipe ativa do participante; `reverse()` herda a do original | Não consulta equipes |
| Modo do placar | `RankingMode` `TEAMS`/`INDIVIDUAL`/`OFF` em `SessionRankingService` | `mode` e `teams` ausentes do JSON; `TEAMS` é recusado; um `TEAMS` gravado é lido como `INDIVIDUAL` (rollback) |
| Hard delete | `ClassroomService.hardDelete` remove membros antes dos participantes e equipes depois do ledger | Igual |
| Tipos do frontend | `lib/ranking-api.ts` com campos opcionais | Sem mudança visual |

Regras de privacidade no placar público em `TEAMS`:

- só equipes ativas com 2 ou mais membros e com pontos na aula;
- posições recalculadas entre as projetáveis, então uma equipe oculta não deixa lacuna;
- sem ids, membros, contagem de membros nem nomes de alunos; a lista individual vai vazia;
- `OFF` não pode ser projetado.

Identidade visual: cor + forma de vocabulário fechado (6 cores × 6 formas). As 6 primeiras equipes diferem nas duas, então a cor nunca é o único indicador. Os valores de cor ficam nos tokens C4.3 do frontend; o backend só guarda as chaves.

## Evidências

- VERIFICADO: `TeamIdentityTest` (3), `SessionRankingTeamsTest` (5), `SessionRankingServiceTest` sem alteração, `SessionRuntimeSnapshotServiceTest` sem alteração.
- VERIFICADO em PostgreSQL 16 local: `SessionTeamScoreSnapshotIT` (5: instantâneo, troca de equipe sem reescrever histórico, reversão herda a equipe, equipe arquivada não entra, flag desligada ignora equipes, hard delete), `SecurityAndMigrationIT` e `ManualScoreIdempotencyIT`. A CI usa PostgreSQL 17 via Testcontainers.
- NÃO VERIFICADO: interface do professor e do projetor para equipes (fatia seguinte).

## Pendências

1. Decisão do Wess: equipes são os grupos da aula com nome e identidade (recomendado) ou um conceito separado.
2. Formação (equilibrada e manual) e API `/api/sessions/{id}/teams`, 404 com a flag desligada.
3. Interface: formação no Teach, placar por equipe no projetor (sobre o PR #209) e "minha equipe" no Learn.
4. Testes de concorrência da atribuição e e2e com axe para identificar equipes sem depender da cor.
