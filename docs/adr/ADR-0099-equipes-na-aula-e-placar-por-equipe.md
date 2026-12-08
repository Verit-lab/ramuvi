# ADR-0099 — Equipes na aula e placar por equipe

- **Status:** Aprovado com as recomendações em 2026-12-02. Revisão 2 implementada no PR #210 conforme seu registro; aceite integrado pendente.
- **Data:** 2026-12-02
- **Decisores:** equipe Ramuvi
- **Escopo:** produto | dados | UX

## Contexto

Em 02/12/2026 o responsável do produto decidiu (DECLARADO):
- o placar padrão da aula é por equipes;
- o Top 5 individual anônimo existe como opção, desabilitada por padrão;
- o ranking pode ser desativado.

Em seguida escolheu tratar equipes como fatia de domínio própria, depois da Home da turma, sem simular equipes na interface.

Estado verificado em `main` (`aaa4d30`):

- não existe modelo de **equipe** (nome, identidade visual, pontuação) no domínio, nas migrações (até V86) nem na API;
- **existe** a mecânica de **grupos da aula** (`MechanicsService.organizeGroups` e `setGroups`, `POST/PUT /api/sessions/{id}/mechanics/groups`). Ela particiona os alunos presentes em grupos sem nome, guardados como JSON no estado `GROUPS` da sessão. A formação automática equilibra os pares, evitando repetir duplas com base no histórico da turma (`group_history`). Esses grupos aparecem na Arena. A revisão 1 desta ADR omitiu essa mecânica;
- `ScoreEvent` é o ledger de XP por aluno (ADR-0007, ADR-0037, ADR-0057), com `classroom`, `student`, `session` opcional, origem e reversão;
- o placar da aula (`SessionRankingService`) é uma projeção desse ledger por participante da sessão. A apresentação fica salva por sessão com `visible`, `anonymized` e `limit` (`TOP_5` ou todos). O padrão é oculto, anônimo e Top 5;
- o projetor recebe `PUBLIC_RANKING_STATE` e nunca exibe participantes sem pontuação.

O posicionamento do produto (26/11) diz que a gamificação incentiva participação e colaboração, não competição individual, e que o acompanhamento individual é privado.

## Revisão 2 (2026-12-02): equipes são os grupos da aula com identidade

A revisão 1 criava um conceito paralelo aos grupos existentes, o que daria ao professor duas partições diferentes da mesma turma na mesma aula. A revisão 2 unifica:

- **Equipe é o grupo da aula com identidade.** Formar equipes usa os mesmos caminhos dos grupos: a formação automática equilibrada com histórico de pares e a manual. A formação passa a gravar as linhas de `session_teams` e `session_team_members`, que são a fonte de verdade. O estado `GROUPS` continua existindo como projeção de runtime derivada das equipes, e a Arena e os clientes atuais continuam funcionando.
- **Identidade:** cada equipe recebe nome, forma e cor do vocabulário do Design System, automaticamente na formação ("Equipe 1", forma e cor distintas) e editável pelo professor.
- **Formação aleatória com semente** (item 5 da revisão 1) é substituída pelo algoritmo equilibrado existente, que já evita repetir duplas. A semente deixa de ser necessária: a formação fica registrada em `group_history`.
- O restante (equipe por aula, instantâneo em `score_events`, modos `TEAMS`/`INDIVIDUAL`/`OFF`, privacidade e flag) não muda. A migração foi renumerada para V91 antes da integração.
- Com a flag desligada, os grupos funcionam exatamente como hoje.

## Decisão (revisão 1, ajustada pela revisão 2)

### 1. Equipe pertence à aula, não à turma

Cada `ClassSession` pode ter equipes próprias. Equipes não são persistidas na turma nem atravessam aulas. Isso evita rótulos permanentes sobre alunos e simplifica a privacidade. O professor pode **copiar** a formação da aula anterior da mesma turma, como uma ação explícita que cria cópias, nunca uma referência compartilhada.

### 2. Modelo de dados (migração aditiva V91)

- `session_teams`:
  - `id`, `session_id` (FK), `name` (até 40), `color_key` e `shape_key` (vocabulário fechado: cor e forma vêm do Design System, nunca texto livre), `position`, `created_at` e `archived_at`;
  - únicos: `(session_id, name)` e `(session_id, color_key, shape_key)`;
  - limite de 2 a 12 equipes por aula.
- `session_team_members`:
  - `session_id`, `team_id` e `participant_id` (FK para `session_participants`), `assigned_at`;
  - único `(session_id, participant_id)`: um aluno está em no máximo uma equipe por aula.
- `score_events.team_id` (nullable, FK). É um **instantâneo** da equipe do aluno no momento do lançamento, preenchido pelo serviço de pontuação. Eventos antigos ficam `NULL`.

Equipes são arquivadas, não apagadas, quando já há eventos que as referenciam (ADR-0042).

### 3. Pontuação da equipe

A pontuação da equipe é a soma dos `ScoreEvent` válidos da sessão com aquele `team_id`, incluindo as reversões (ADR-0007).

- **Trocar um aluno de equipe** não reescreve o histórico: o que ele já fez continua com a equipe anterior.
- **Corrigir a atribuição** de eventos passados é uma operação explícita do professor, que gera reversão e novo lançamento. Fica fora do MVP.

Não há pontuação "da equipe" sem aluno: o ledger continua por aluno, e o placar de equipe é uma projeção.

### 4. Apresentação do placar

`StoredPresentation` ganha `mode`, com os valores `TEAMS` (padrão), `INDIVIDUAL` e `OFF`.

- `TEAMS`:
  - mostra nome, forma, cor e pontuação de cada equipe;
  - nunca mostra membros nem contribuições individuais no projetor;
  - com zero equipes na aula, o professor vê "Forme equipes para usar o placar". O projetor não exibe placar. Nada é criado automaticamente.
- `INDIVIDUAL`:
  - é o placar atual (Top 5, anônimo por padrão);
  - só é ativado por escolha explícita do professor, a cada aula.
- `OFF`: o placar não é exibido.

`visible` continua `false` por padrão: projetar qualquer placar é ação explícita. Sessões já gravadas sem `mode` são lidas como `INDIVIDUAL`, o comportamento atual. Isso preserva aulas em andamento e históricos. Se a flag for desligada após uso de `TEAMS`, o estado efetivo individual é oculto, anônimo e Top 5; a autorização de projeção coletiva nunca é reaproveitada para indivíduos. O JSON anterior não é reescrito pela leitura.

### 5. Formação (MVP)

- **Manual:** o professor cria equipes e atribui participantes presentes.
- **Aleatória equilibrada:** o servidor distribui os presentes em N equipes de tamanhos que diferem no máximo em 1, com semente registrada para auditoria. O professor revisa antes de confirmar.
- **Fora do MVP:** autosseleção pelo aluno, equilíbrio por desempenho (exporia dados individuais) e equipes persistentes na turma.

Participantes que entram depois da formação ficam "sem equipe" até o professor atribuir. Seus pontos nesse intervalo têm `team_id` `NULL` e não entram em nenhuma equipe, sem atribuição retroativa automática.

### 6. Aluno

O aluno vê o nome, a forma e a cor da própria equipe, e a pontuação dela. Não vê os membros das outras equipes. O acompanhamento individual continua privado (Learn).

### 7. Acessibilidade

Cada equipe é identificada por **nome + forma + cor**, nunca só por cor. Os pares de contraste da paleta de equipe entram no teste de fundamentos (7:1 para texto). O projetor segue `--projector-*`.

### 8. Contratos e entrega

- Os endpoints novos ficam sob `/api/sessions/{id}/teams`, apenas para o professor dono da sessão (CRUD, atribuição, formação aleatória com prévia e confirmação, cópia da aula anterior).
- No realtime, `SESSION_TEAMS_STATE` vai para o professor e o aluno (este recebe só a própria equipe), e `PUBLIC_RANKING_STATE` ganha `mode` e `teams[]`.
- As mudanças são aditivas: clientes antigos ignoram os campos novos.
- A flag `APP_SESSION_TEAMS_ENABLED` vem desligada por padrão. Com ela desligada, `mode` fica restrito a `INDIVIDUAL` e `OFF`, e a API de equipes responde 404.
- Rollback: desligar a flag. As tabelas ficam inertes e a coluna `team_id` permanece nula.

## Consequências

### Positivas

- O placar padrão alinha com o posicionamento: colaboração, sem exposição individual.
- O ledger único e a auditoria são preservados. O placar de equipe é reconstruível.
- O instantâneo em `score_events` evita recalcular o histórico quando a formação muda.
- A mudança de dados é pequena, aditiva e protegida por flag.

### Custos e riscos

- Mais um conceito na condução da aula. A formação precisa caber em poucos passos.
- `team_id` em `score_events` exige que todos os pontos de lançamento passem pelo serviço que resolve a equipe. Sem isso, há eventos com equipe ausente indevidamente. É preciso inventário dos pontos de criação (Arena, Buzzer, Quiz, Boss Battle, manual, atividades em aula).
- Projetar o placar de equipe com uma equipe muito pequena pode revelar contribuição individual. Proposta: exigir mínimo de 2 membros por equipe para projetar.
- Os testes de concorrência para a atribuição simultânea e a formação aleatória precisam de PostgreSQL real.

## Alternativas consideradas

### A. Equipes persistentes na turma

Reaproveitam a formação, mas criam rótulos de longo prazo e exigem regras de histórico, transferência e privacidade entre aulas. A cópia explícita da aula anterior entrega o reaproveitamento sem esse custo. Rejeitada no MVP.

### B. Calcular o placar da equipe pela formação atual, sem `team_id` no evento

Dispensa a coluna, mas trocar um aluno de equipe moveria pontos já conquistados. Isso é surpreendente e auditável apenas indiretamente. Rejeitada.

### C. Ledger próprio de pontos de equipe

Daria liberdade a pontos coletivos, mas duplica a fonte de verdade (contra ADR-0007). Pontos coletivos, se aprovados, entram depois como `ScoreEvent` por membro com origem própria. Rejeitada.

### D. Manter só o placar individual até a v0.15

Não atende à decisão de 02/12. O responsável escolheu a fatia de domínio.

## Critérios de validação

- [ ] Migração V91 aditiva, ensaiada V90→V91 em PostgreSQL isolado. Nenhuma migração publicada é alterada.
- [ ] Com a flag desligada, a API e o projetor ficam idênticos ao comportamento atual (testes de regressão de ranking existentes passam sem alteração).
- [ ] O placar de equipe é reconstruível só a partir de `score_events`. Trocar de equipe não move pontos anteriores.
- [ ] O projetor nunca exibe membros nem pontos individuais em `TEAMS`. O aluno vê apenas a própria equipe.
- [ ] Sem equipes na aula, nada é criado nem simulado. O professor vê o caminho para formar equipes.
- [ ] A formação equilibrada existente preserva a regra de tamanhos e histórico de pares; formação manual permanece disponível (revisão 2).
- [ ] As equipes são identificáveis sem depender da cor (e2e com axe e verificação de nome e forma).
- [ ] Autorização: só o professor dono da sessão altera equipes. Aluno e projetor só leem o permitido.

## Respostas do responsável (2026-12-02)

1. Mínimo de 2 membros por equipe para projetar: aprovado.
2. A cópia da formação da aula anterior fica para depois do MVP.
3. `TEAMS` é o padrão apenas em aulas novas.

## Perguntas da revisão 1 (respondidas)

1. Mínimo de 2 membros por equipe para projetar o placar: confirmar.
2. A cópia da formação da aula anterior entra no MVP ou depois?
3. Ao ligar a flag, `mode` padrão `TEAMS` vale para aulas novas apenas (recomendado) ou também para as em andamento?

## Relações

- ADRs relacionados: ADR-0007, ADR-0037, ADR-0042, ADR-0057, ADR-0066
- Substitui: nenhum
- Substituído por: nenhum

### Refinamento de entrega I5.3 (04/12/2026)

Com a flag ligada, o placar coletivo usa ALL (até 12 equipes elegíveis), e o
Top 5 individual usa rótulos genéricos em vez de iniciais. Estados legados
individuais com nomes ou ALL passam a ficar ocultos quando a flag está ligada;
estados já anônimos/Top 5 preservam a visibilidade. Com a flag desligada, o
contrato legado permanece. A projeção exige consentimento explícito, não mostra
um placar coletivo vazio e falha fechada quando desconectada. Esta política
reduz exposição direta, não garante anonimato contra inferência. Ver
[I5.3 — Placar e projetor](../v0.14/I5_3_PLACAR_PROJETOR.md).
