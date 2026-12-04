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

## I5.1 — Segurança e integridade (04/12/2026)

Base 530551e (PR #212). A flag permanece desligada. Não há mudança de migração,
contrato de endpoints, frontend ou dependência nesta fatia.

- Edição de equipe utiliza o mesmo bloqueio pessimista da aula que a formação
  e o encerramento. Duas edições concorrentes não podem reivindicar o mesmo nome:
  uma vence, a outra recebe erro de domínio. A atualização de apresentação também
  utiliza esse bloqueio quando Teams está ativo.
- Mudança de modo não herda a visibilidade do modo anterior. Exibir o novo modo
  exige comando explícito; atualizações no modo individual sob a flag ativa
  aplicam Top 5 anônimo. A leitura de JSON legado e o contrato com flag desligada
  permanecem compatíveis.
- Formação, arquivamento e edição da equipe solicitam atualização do placar
  pelas projeções existentes, notificadas após commit; não enviam membros ao projetor.
- HTTP: professor autenticado + CSRF; anônimo recebe 401, aluno OIDC recebe 403;
  equipe de outra aula recebe 404. O modelo atual tem um único professor
  configurado por instância, sem propriedade por professor/turma; isto não
  comprova isolamento multi-docente.
- Migração V90→V91 em PostgreSQL 17 isolado com dados anteriores: presença e XP
  preservados, team_id nulo sem backfill, tabelas de equipe vazias e Flyway validado.
  SQL de V91 e hash de release permanecem intactos.

Evidência local: 12/12 testes unitários direcionados de ranking e 17/17
integrações (SessionTeamsHttpIT, SessionTeamFormationIT, SessionTeamScoreSnapshotIT,
SessionTeamsDisabledIT, SessionTeamsMigrationIT, ActivityAvailabilityMigrationIT,
ParticipantCredentialMigrationIT) aprovados em PostgreSQL 17.11. OIDC utiliza
provedor de teste, não conta Google real. CI anterior do PR #212
(run 47374514194) sem logs/steps; causa não comprovada.

Pendências I5.1: concorrência de atribuição de XP versus reorganização,
inclusive lote/Quiz, análise da ordem de bloqueios (Quiz já bloqueia rodada
antes de lançar XP, enquanto finalizar aula bloqueia aula antes da rodada),
integridade relacional entre aulas em nível de banco, testes de entrega
WebSocket e revalidação integral de CI. Não introduzir lock de aula no caminho
genérico de pontuação sem reconciliar essa ordem, para evitar deadlock.
Interface e teste físico permanecem pendentes. NO-GO para merge/release/deploy.

Regressão unitária completa após as alterações: 361/361; contrato v0.14.0 aprovado.

## I5.1c — Integridade transacional do XP (04/12/2026)

Base: 7e9368ed, PR #212. A feature flag continua desligada. Não há alteração de
frontend, dependências ou APIs nesta fatia.

- Com Teams ativo, criação individual, lote e reversão de XP serializam pelo
  bloqueio pessimista da sessão antes dos locks de idempotência/ledger. Lotes
  adquirem sessões distintas em ordem de UUID e locks de idempotência em ordem
  dos hashes efetivos (incluindo colisões), evitando inversões entre lotes.
- Quiz com Teams ativo adquire sessão antes da rodada em abertura, resposta,
  avaliação, revelação e fechamento; a ordem é compatível com o encerramento
  da aula. O sorteio já adquire sessão antes do lançamento de XP. A importação
  de resultado externo não informa sessão e continua independente.
- A atribuição do XP observa a formação comprometida anterior à obtenção do
  lock; reversão herda o vínculo original. Ajustes históricos continuam
  permitidos. Com a flag desligada, os novos locks de sessão não são aplicados;
  apenas a ordenação dos hashes de idempotência foi aprimorada.
- V92, aditiva, mantém V91 imutável. FKs compostas impedem vínculos de equipe e
  participante de outra aula e XP com equipe fora da sessão; CHECK impede XP
  com equipe e sem sessão. Violações anteriores interrompem a migração, sem
  reparo ou reatribuição automática. Contrato de release passa a fixar V92
  por hash e mantém V88 intencionalmente ausente.
- Testes: 361/361 unitários completos, 45/45 IT direcionados (PostgreSQL 17.11),
  incluindo concorrência lote/reorganização, corrida Quiz/encerramento,
  snapshot e reversão, Quiz com flag desligada, idempotência, exclusão de
  turma, schema e upgrade V90→V92. A restrição foi exercitada com SQL direto
  (quatro vínculos inválidos rejeitados e um válido aceito). Contrato da
  candidata aprovado. Não é ensaio de carga nem prova geral de ausência de
  deadlocks; a corrida Quiz/encerramento aceita qualquer ordem válida.
- Pendentes: stress multi-sessão, upgrade V91→V92 com equipes reais existentes,
  teste de entrega WebSocket em concorrência, eventual contenção de respostas
  simultâneas no Quiz, CI integral, OIDC real e homologação física. O modelo
  multi-docente continua fora desta fatia. CI anterior 47387460658 reprovada
  antes de apresentar logs verificáveis; causa não comprovada.
- Sem merge, deploy, ativação de flag ou alteração da VPS. GO condicional para
  construção da interface Teach com a flag em ambiente isolado; NO-GO para
  ativação em ambiente compartilhado e release até fechar gates.

Testes do contrato de lineage: 9/9 aprovados.
