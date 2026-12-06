# Architecture Decision Records — Arena Dev

Este diretório registra as decisões arquiteturais, de produto e de UX que orientam a evolução do Arena Dev.

## Convenção

Cada decisão usa um ADR numerado e segue o ciclo:

- `Proposto` — em discussão;
- `Aceito` — decisão vigente;
- `Substituído` — uma decisão posterior passou a valer;
- `Rejeitado` — opção avaliada e descartada.

ADRs aceitos **não devem ser reescritos para esconder mudanças de direção**. Quando uma decisão relevante mudar, crie um novo ADR e indique qual registro ele substitui.

## Índice

| ADR | Decisão | Status |
| --- | --- | --- |
| [ADR-0001](ADR-0001-baseline-ux-sem-regressao.md) | Preservar a V1 como baseline de UX durante a reengenharia | Aceito |
| [ADR-0002](ADR-0002-monolito-modular-e-stack.md) | Monólito modular com Next.js, Spring Boot, PostgreSQL e Docker | Aceito |
| [ADR-0003](ADR-0003-turma-como-contexto-raiz.md) | Turma como contexto raiz da experiência | Aceito |
| [ADR-0004](ADR-0004-sessao-representa-aula.md) | Sessão representa a aula e contém múltiplas dinâmicas | Aceito |
| [ADR-0005](ADR-0005-identidade-matricula-e-participacao.md) | UUID interno, matrícula de negócio e participação por sessão | Aceito |
| [ADR-0006](ADR-0006-backend-autoritativo-e-tempo-real.md) | Backend autoritativo; WebSocket apenas onde tempo real agrega valor | Aceito |
| [ADR-0007](ADR-0007-scoreevent-e-ranking.md) | ScoreEvent como fonte de verdade e ranking como projeção | Aceito |
| [ADR-0008](ADR-0008-sorteio-inteligente.md) | Preservar sorteio inteligente e migrar decisão para o backend | Aceito |
| [ADR-0009](ADR-0009-organizacao-individual-duplas-grupos.md) | Individual, duplas, trios e grupos com histórico sem falsos pareamentos | Aceito |
| [ADR-0010](ADR-0010-atividades-pertencem-a-turma.md) | Atividades pertencem à turma e podem ser copiadas entre turmas | Aceito |
| [ADR-0011](ADR-0011-questoes-na-atividade-e-json-v1.md) | Questões na atividade, JSON v1 e Prompt Builder provider-agnostic | Aceito |
| [ADR-0012](ADR-0012-arena-consome-atividades-opcionalmente.md) | Arena pode consumir questões de atividades sem depender delas | Aceito |
| [ADR-0013](ADR-0013-ferramentas-externas-de-quiz.md) | Integrar ferramentas externas em vez de recriar seus ecossistemas | Aceito |
| [ADR-0014](ADR-0014-migracao-incremental-localstorage-api.md) | Migração incremental de localStorage para API/PostgreSQL | Aceito |
| [ADR-0015](ADR-0015-ux-de-atividades-com-modais.md) | Atividades em lista/cards; criação, questões e entregas em modal | Aceito |
| [ADR-0016](ADR-0016-dinamicas-e-ferramentas-auxiliares.md) | Separar dinâmicas de aula de ferramentas auxiliares | Aceito |
| [ADR-0017](ADR-0017-tres-experiencias-mesmo-sistema.md) | Professor, aluno e projetor como três experiências do mesmo sistema | Aceito |
| [ADR-0018](ADR-0018-fronteira-limpa-na-migracao-do-dominio-de-turma.md) | Fronteira limpa ao migrar Classroom/Student/Enrollment para o backend | Aceito |
| [ADR-0019](ADR-0019-sessao-e-presenca-no-backend-runtime-local-das-mecanicas.md) | Sessão e presença no backend; runtime local separado para mecânicas ainda não migradas | Aceito |
| [ADR-0020](ADR-0020-mecanicas-e-atividades-autoritativas-no-backend.md) | Atividades e mecânicas da sessão autoritativas no backend | Aceito |
| [ADR-0021](ADR-0021-turma-como-workspace-e-arena-focada-na-sessao.md) | Turma como workspace e Arena focada na sessão | Aceito |
| [ADR-0022](ADR-0022-visao-geral-do-sistema-e-home-contextual-da-turma.md) | Visão geral do sistema separada da Home contextual da Turma | Aceito |
| [ADR-0023](ADR-0023-join-temporario-e-buzzer-autoritativo.md) | Join temporário por sessão e Buzzer autoritativo | Aceito |
| [ADR-0024](ADR-0024-fronteira-de-seguranca-e-hardening-realtime.md) | Fronteira de segurança do professor e hardening realtime | Aceito |
| [ADR-0025](ADR-0025-release-readiness-e-versionamento.md) | Release readiness, versionamento `0.3.x` e fronteira de rollback | Aceito |
| [ADR-0026](ADR-0026-community-mit-e-produto-comercial-verit.md) | Community até v0.4 e linha proprietária a partir da v0.5 | Aceito |
| [ADR-0027](ADR-0027-live-stage-e-projecoes-por-audiencia.md) | Live Stage autoritativo e projeções por audiência | Aceito |
| [ADR-0028](ADR-0028-preferred-name-e-identidade-de-dispositivo.md) | Preferred name por matrícula e identidade opaca de dispositivo | Aceito |
| [ADR-0029](ADR-0029-orquestracao-live-flow-live-stage.md) | Live Flow orquestra Live Stage sem duplicar runtimes especializados | Aceito |
| [ADR-0030](ADR-0030-runtime-snapshot-publico-e-reconnect.md) | Snapshot público de runtime e política de reconnect | Aceito |
| [ADR-0031](ADR-0031-session-event-linha-do-tempo-operacional.md) | SessionEvent como linha do tempo operacional, não como runtime | Aceito |
| [ADR-0032](ADR-0032-hardening-e-release-gate-v0-4.md) | Hardening, E2E e fronteira de evidência para a release v0.4.0 | Aceito |
| [ADR-0033](ADR-0033-quiz-runtime-e-respostas-estruturadas.md) | Quiz Runtime reutiliza ActivityQuestion e preserva ScoreEvent como fonte de XP | Aceito |
| [ADR-0034](ADR-0034-maquina-de-estados-do-quiz-e-resposta-mutavel.md) | Máquina de estados do Quiz e resposta mutável antes do lock | Aceito |
| [ADR-0035](ADR-0035-resposta-quiz-rest-e-websocket-como-projecao.md) | Resposta de Quiz via REST; WebSocket permanece como projeção | Aceito |
| [ADR-0036](ADR-0036-reveal-do-quiz-e-fechamento-nao-implicito.md) | Reveal do Quiz é explícito; fechar não revela resultado | Aceito |
| [ADR-0037](ADR-0037-avaliacao-no-lock-e-scoreevent-como-ledger-de-xp.md) | Avaliação no lock; ScoreEvent permanece ledger exclusivo de XP | Aceito |

| [ADR-0045](ADR-0045-jornada-e-estudo-sequencial-nao-workflow-de-atividades.md) | Jornada é estudo sequencial, não workflow de atividades | Aceito |
| [ADR-0046](ADR-0046-arena-learning-core.md) | Arena Learning Core como fundação da v0.9 | Aceito |
| [ADR-0047](ADR-0047-interaction-como-primitive-comum.md) | Interaction como primitive comum e migração progressiva | Aceito |
| [ADR-0048](ADR-0048-learning-target-content-ref-e-provenance.md) | LearningTarget separado de conteúdo e proveniência rastreável | Aceito |
| [ADR-0049](ADR-0049-evidence-nao-e-mastery-ia-consome-dominio.md) | LearningEvidence não é Mastery e IA consome o domínio | Aceito |
| [ADR-0050](ADR-0050-history-rewrite-v05-license-boundary.md) | Saneamento do histórico e fronteira proprietária v0.5+ | Aceito |

## Template

Use [TEMPLATE.md](TEMPLATE.md) para novas decisões.

- [ADR-0038 — Feedback pedagógico derivado e decisões explícitas](ADR-0038-feedback-pedagogico-derivado-e-decisoes-explicitas.md)
- [ADR-0039 — Cache da PWA serve ao shell, nunca à verdade do domínio](ADR-0039-pwa-cache-de-shell-nao-e-verdade-do-dominio.md)
- [ADR-0040 — Release v0.5 exige evidência operacional no mesmo SHA](ADR-0040-release-gate-v0.5-e-evidencia-no-mesmo-sha.md)
- [ADR-0041 — Identidade de turma por tokens semânticos](ADR-0041-identidade-da-turma-por-tokens-semanticos.md)
- [ADR-0042 — Hard delete explícito sem cascade global](ADR-0042-hard-delete-explicito-sem-cascade-global.md)
- [ADR-0043 — ActivitySubmission como fonte de verdade e IA supervisionada](ADR-0043-activitysubmission-fonte-de-verdade-e-ia-supervisionada.md)
- [ADR-0044 — SubmissionItem representa entregas polimórficas](ADR-0044-submissionitem-entrega-polimorfica.md)

- [ADR-0045 — Jornada é estudo sequencial, não workflow de atividades](ADR-0045-jornada-e-estudo-sequencial-nao-workflow-de-atividades.md)

### Decisões da linha v0.10 (08/10/2026)

- [ADR-0050 — LearningCycle e Confidence](ADR-0050-learning-loop-cycle-and-confidence-boundaries.md)
- [ADR-0051 — Seleção e desfecho](ADR-0051-selection-outcome-and-draw-policy.md)
- [ADR-0052 — Recursos externos como placements](ADR-0052-external-resources-as-placements.md)

- [ADR-0053 — Limitação de identidade docente única na v0.10](ADR-0053-single-operator-teacher-security-boundary.md)
- [ADR-0054 — Peer Instruction pelo LearningCycle](ADR-0054-peer-instruction-through-learning-cycle.md)
- [ADR-0055 — Clínica do Erro com interpretação docente](ADR-0055-error-clinic-teacher-annotations.md)
- [ADR-0056 — Bootstrap em lote e mecânicas sob demanda](ADR-0056-dashboard-batch-bootstrap-and-lazy-mechanics.md)
- [ADR-0057 — Reversão idempotente de XP](ADR-0057-xp-reversal-idempotency-and-participation-independence.md)
- [ADR-0058 — PWA seguro e recuperação de conexão](ADR-0058-pwa-versioned-offline-shell-and-connection-recovery.md)
- [ADR-0059 — Biblioteca contextual e material canônico na Arena](ADR-0059-canonical-library-context-in-arena.md)
- [ADR-0060 — Autoconfiança opcional e recuperação por evidências](ADR-0060-student-self-confidence-and-evidence-based-recovery.md)
- [ADR-0061 — Painel pedagógico docente](ADR-0061-session-learning-overview-teacher-only.md)
- [ADR-0062 — Candidata v0.10, contrato V55 e rollback](ADR-0062-v010-release-candidate-schema-and-rollback-gate.md)
- [ADR-0063 — Ensaio seguro de rollback binário v0.9↔v0.10](ADR-0063-v09-to-v010-isolated-rollback-rehearsal.md)
- [ADR-0064 — Conciliação de rede e PWA cache](ADR-0064-network-uncertainty-draw-reconciliation-and-pwa-cache.md)
- [ADR-0065 — WebSocket docente: backoff e recuperação offline](ADR-0065-teacher-websocket-backoff-and-offline-recovery.md)

### Decisões propostas para v0.11

- [ADR-0067 — Publicação segura e versionada de materiais](ADR-0067-material-presentation-v011.md) — **Aceito para backend 11.1**; revisão do PR e extensões futuras ainda pendentes.
- [ADR-0068 — Governança editorial e taxonomia](ADR-0068-editorial-provenance-taxonomy-proposal.md) — **Proposto; não aceito juridicamente/pedagogicamente e não implementado na 11.5**.

### Decisões propostas para v0.12.1

- [ADR-0072 — Landing pública e entradas Ramuvi Learn / Ramuvi Teach](ADR-0072-landing-publica-e-entradas-learn-teach.md) — **Proposto**; aguarda homologação da PR.
- [ADR-0073 — Download seletivo e cópia de Jornadas](ADR-0073-journey-offline-permissions.md) — **Implementado em branch; rollout não aceito**.
- [ADR-0074 — Link de ingresso da turma e vínculo por e-mail com prova de turma](ADR-0074-classroom-join-link-and-scoped-email-linking.md) — **Proposto; implementado em branch, não integrado**. Substitui em parte ADR-0070 e o desenho V70.
- [ADR-0075 — Remoção do bootstrap legado de Jornada e escopo dos device claims](ADR-0075-legacy-journey-bootstrap-removal-and-device-claim-scope.md) — **Proposto; implementado em branch, não integrado** (P0 de segurança).
- [ADR-0077 — Sessão HTTP persistente com Spring Session JDBC](ADR-0077-sessao-http-persistente-spring-session-jdbc.md) — **Proposto; implementado em branch, não integrado** (R-04/R-05/R-27, V74).
### Decisões da linha v0.13 (aceitas em 2026-11-26, fechamento da v0.13.1)

- [ADR-0079 — Linhagem de contratos de release e identidade do build implantado](ADR-0079-release-lineage-and-build-identity.md) — **Aceito**.
- [ADR-0080 — Outline canônico v2 e âncoras consumidas pelo leitor](ADR-0080-canonical-outline-v2-and-reader-anchors.md) — **Aceito**.
- [ADR-0081 — Assets de mídia: armazenamento, referência e autorização contextual](ADR-0081-content-media-assets-storage-and-authorization.md) — **Aceito**; retenção aprovada sem exclusão automática.
- [ADR-0082 — HTML estático por bloco explícito (`html-static`)](ADR-0082-static-html-opt-in-blocks.md) — **Aceito**.
- [ADR-0083 — Leitor offline com o renderizador compartilhado e pacote v2 com mídia](ADR-0083-offline-reader-shared-renderer-and-media-package.md) — **Aceito**; offline Safari/iOS depende de homologação física.
- [ADR-0084 — Reuso de materiais da Biblioteca em novas Jornadas](ADR-0084-library-reuse-into-journeys.md) — **Aceito** (com a revisão pontual).

### Decisões propostas para v0.13.4

- [ADR-0085 — Isolamento de recursos interativos](ADR-0085-interactive-content-isolation.md) — **Proposto**; inspeção inicial implementada, execução não autorizada antes dos gates de isolamento.

- [ADR-0086 — Recursos interativos declarativos (perfil v1)](ADR-0086-declarative-interactive-resources.md) — **Proposto**; escopo declarativo aprovado; ativação pendente.

- [ADR-0087 — Persistência e autorização dos recursos interativos](ADR-0087-interactive-resource-revisions.md) — **Proposto**; I3/I4 em implementação; entrega aluno condicionada a I5/I6.

- [ADR-0088 — Composição de recursos educacionais](ADR-0088-educational-content-composition.md) — composição aprovada, backend I5 inicial implementado, ativação pendente.

- [ADR-0089 — Reutilização e atualização explícita de simuladores](ADR-0089-interactive-reuse-and-explicit-updates.md) — decisão de escopo aprovada, ativação pendente.

- [ADR-0090 — Publicação, entrega contextual e recuperação de Jornadas interativas](ADR-0090-interactive-publication-and-contextual-delivery.md) — **Proposto**; planejamento revisado, implementação/ativação pendentes.

- [ADR-0091 — Autonomia das Jornadas e Biblioteca multimodal](ADR-0091-journey-autonomy-and-multimodal-library.md) — **Proposto**; planejamento revisado, implementação/ativação pendentes.

- [ADR-0092 — Disponibilidade offline seletiva de conteúdo interativo](ADR-0092-selective-offline-interactive-content.md) — **Proposto**; planejamento revisado, implementação/ativação pendentes.
- [ADR-0093 — Publicação contextual de composição interativa na Arena](ADR-0093-arena-interactive-publication.md) — **Proposto**; V82 e leitores em validação.

- [ADR-0094 — Correção determinística e avaliação por questão](ADR-0094-question-based-objective-grading.md) — implementação local; integração com V82 e homologação pendentes.

- [ADR-0095 — Revisão controlada de gabarito](ADR-0095-objective-key-revision.md) — candidato v0.13.5, aceite pendente.

- [ADR-0097 — Limite absoluto da sessão ao vivo](ADR-0097-live-session-expiry.md) — **Proposto**; limite de quatro horas solicitado, implementação candidata, aceite operacional pendente.

- [ADR-0098 — Materiais independentes do palco](ADR-0098-live-lesson-material-grants.md) — **Proposto**; V85 candidata, dependente de V84 e novo contrato de release.
- [ADR-0099 — Equipes na aula e placar por equipe](ADR-0099-equipes-na-aula-e-placar-por-equipe.md) — **Aprovado (rev. 1)**, revisão 2 unifica com os grupos da aula; V87 candidata, atrás de `APP_SESSION_TEAMS_ENABLED` (desligada).

- [ADR-0096 — Backup cifrado por streaming e pontos de recuperação pareados](ADR-0096-encrypted-recovery-points.md) — **Proposto**; implementação local, aceite operacional pendente.

- [ADR-0100 — Arena de membros dentro do Learn](ADR-0100-learn-member-arena.md)

- [ADR-0101 — Histórico de entregas e devolutivas no Learn](ADR-0101-learn-submission-history.md)

- [ADR-0102 — Disponibilização assíncrona e autorização contextual](ADR-0102-async-activity-authorization.md)

- [ADR-0103 — Proveniência das credenciais e autorização transacional assíncrona](ADR-0103-participant-credential-provenance-and-async-locks.md)

- [ADR-0104 — Identidade docente, propriedade e isolamento institucional (proposto)](ADR-0104-teacher-ownership-and-institutional-isolation.md)
