# v0.14: equipes da aula e placar por equipe (ADR-0099)

Status: domínio implementado atrás de `APP_SESSION_TEAMS_ENABLED=false`. Interface ainda não implementada.

## Decisões aplicadas

- Placar por equipes é o padrão (Wess, 02/12). Top 5 individual anônimo continua como opção, oculto por padrão.
- ADR-0099 aprovada com as recomendações (02/12):
  - mínimo de 2 membros para projetar uma equipe;
  - cópia da formação da aula anterior fica para depois do MVP;
  - `TEAMS` é o padrão só com a flag ligada e em aulas sem estado de placar gravado.
- Equipes são os grupos da aula com nome e identidade (Wess, 02/12, ADR-0099 revisão 2).

## O que esta fatia entrega

| Parte | Onde | Comportamento com a flag desligada |
|---|---|---|
| Migração V91 | `session_teams`, `session_team_members`, `score_events.team_id` | Tabelas vazias, coluna sempre nula |
| Entidades | `br.com.arenadev.team` (`SessionTeam`, `SessionTeamMember`, `TeamIdentity`) | Sem uso |
| Instantâneo no ledger | `ScoreEventService.build()` grava a equipe ativa do participante; `reverse()` herda a do original | Não consulta equipes |
| Modo do placar | `RankingMode` `TEAMS`/`INDIVIDUAL`/`OFF` em `SessionRankingService` | `mode` e `teams` ausentes do JSON; `TEAMS` é recusado; um `TEAMS` gravado é lido como `INDIVIDUAL`, oculto, anônimo e Top 5 (rollback seguro; exige nova ação para projetar) |
| Hard delete | `ClassroomService.hardDelete` remove membros antes dos participantes e equipes depois do ledger | Igual |
| Formação | `MechanicsService.organizeGroups` e `setGroups` chamam `SessionTeamService.syncFromGroups` | Não chamada: grupos como antes |
| API do professor | `GET /api/sessions/{id}/teams`, `PATCH /api/sessions/{id}/teams/{teamId}` (nome, cor, forma) | Controller não registrado: 404 |
| Tipos do frontend | `lib/ranking-api.ts` com campos opcionais | Sem mudança visual |

Regras de privacidade no placar público em `TEAMS`:

- só equipes ativas com 2 ou mais membros e com pontos na aula;
- posições recalculadas entre as projetáveis, então uma equipe oculta não deixa lacuna;
- sem ids, membros, contagem de membros nem nomes de alunos; a lista individual vai vazia;
- `OFF` não pode ser projetado.

Regras da formação:

- de 2 a 12 grupos viram equipes; fora disso (por exemplo, grupos de 1 ou um grupo só) a aula fica sem equipes;
- reorganizar reaproveita as equipes ativas por posição, então nomes editados pelo professor ficam; as que sobram são arquivadas;
- novas equipes recebem "Equipe N" e a próxima identidade livre;
- pontos já lançados mantêm a equipe do momento do lançamento;
- nome e identidade são únicos entre as equipes ativas da aula; aula encerrada não aceita edição.

Identidade visual: cor + forma de vocabulário fechado (6 cores × 6 formas). As 6 primeiras equipes diferem nas duas, então a cor nunca é o único indicador. Os valores de cor ficam nos tokens C4.3 do frontend; o backend só guarda as chaves.

## Evidências

- VERIFICADO: `TeamIdentityTest` (3), `SessionRankingTeamsTest` (5), `SessionRankingServiceTest` sem alteração, `SessionRuntimeSnapshotServiceTest` sem alteração.
- VERIFICADO em PostgreSQL 16 local: `SessionTeamScoreSnapshotIT` (5: instantâneo, troca de equipe sem reescrever histórico, reversão herda a equipe, equipe arquivada não entra, flag desligada ignora equipes, hard delete), `SecurityAndMigrationIT` e `ManualScoreIdempotencyIT`. A CI usa PostgreSQL 17 via Testcontainers.
- VERIFICADO em PostgreSQL 16 local: `SessionTeamFormationIT` (6) e `SessionTeamsDisabledIT` (1, flag desligada: sem equipes, sem controller, payload sem `mode`), além de `ManualGroupsIT`, `ClassroomHardDeleteIT` e a suíte de testes unitários.
- NÃO SE APLICA: `ContentMediaIT` falha localmente porque o contêiner roda como root (arquivo somente leitura continua gravável); sem relação com equipes. A CI é a referência.
- NÃO VERIFICADO: interface do professor e do projetor para equipes (fatia seguinte).

## Pendências

1. Interface: formação no Teach, placar por equipe no projetor (sobre o PR #209) e "minha equipe" no Learn.
2. Testes de concorrência da atribuição e e2e com axe para identificar equipes sem depender da cor.

**Ordem de integração:** V91 sucede V89/V90 do PR #205. A V87 de símbolos já está aplicada na homologação; não alterar o SQL da migração de equipes nem promover este PR antes da reconciliação com #205.
