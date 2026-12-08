# I4.R5d — Disponibilização docente de atividades

Data: 2026-12-03. Base 6a373b8. Escopo: preparar publicação explícita sem disponibilizar o runner do Learn. ADR-0102 permanece proposta para ativação; este incremento concretiza a persistência e a gestão docente sob flag.

## Entregas e limites
| ID | Resultado |
| --- | --- |
| D01 | Verificada a colisão V87: #205 símbolos, #210 equipes (1692c50d). V88 proposta reservada a equipes, V89 candidata a disponibilização. Conciliação efetiva de #210 ainda pendente. Não aplicar V89 antes de V88 nem usar outOfOrder para contornar. |
| D02 | V89 aditiva: tabela activity_availability, FK UNIQUE para activities, cascade na exclusão, datas e autoria de publicação/retirada, version e checks. Nenhuma publicação criada por backfill. |
| D03 | ROLE_TEACHER e CSRF existentes; serviço revalida flag e papel, resolve atividade no servidor. ADR-0053: um operador docente por instalação, sem ownership multi-tenant. |
| D04 | Publicação explícita única por atividade interna salva com questões, turma ativa e estudos habilitados. Janela opcional com instantes UTC; retirada por versão, sem apagar entrega, sem editar a janela nem republicar no MVP. Lock pessimista da atividade serializa publicação/retirada e usa restrição UNIQUE, versão otimista persistida. |
| D05 | Painel na etapa Conferir e salvar do editor; requer atividade salva, bloqueia publicar se há alterações não salvas, confirmação separada. Conversão de data local a UTC, rejeição de horário inválido/ambíguo em transições de fuso, fuso do navegador indicado. |
| D06 | Estados DRAFT/SCHEDULED/AVAILABLE/CLOSED/REVOKED; leitura e atualização explícita, sem polling. Rótulo Janela aberta não promete acesso do aluno. Nenhuma nova aba ou editor. |
| D07 | Testes HTTP, papel/CSRF, flag OFF, janela inválida, publicação concorrente, stale version, retirada, ausência de rota discente; navegador com mocks em Chromium/WebKit. |
| D08 | Migração V87->V89 testada em PostgreSQL isolado, banco limpo e upgrade sem backfill; regressões JourneyCoreIT, ClassroomJoinLinkHttpIT e ParticipantAnswerKeyIT. Ordem conjunta V88/V89, CI integral e deploy permanecem bloqueados. |

## Contrato
GET /api/activities/{id}/availability; POST /api/activities/{id}/availability/publish {opensAt,closesAt}; POST /api/activities/{id}/availability/revoke {version}. Autenticação e CSRF conforme SecurityConfig. GET retorna DRAFT sem row; flag efetiva OFF retorna 404 sem criar dados. Publicação repetida ou versão obsoleta retorna 409. Respostas de sucesso private/no-store. Não permitir republicação, alteração temporal ou clonagem de janela automaticamente; cópia de atividade não copia publicação. Datas coletivas não alteram o cronômetro individual já persistido. O servidor rejeita janela cujo fechamento não é posterior à publicação/abertura. Metadados de autoria usam nome do principal autenticado, não campo recebido do cliente. Capacidade docente asyncActivities deriva das quatro flags já definidas, mesmo predicado do serviço; cliente fail-closed e Compose/.env.example false. Não adicionar capability discente.

## Riscos e próximos gates
- #210 ainda precisa renumerar a migração não aplicada e integrar/rebase antes do rollout. V89 aplicada sem V88 causaria lacuna de ordenação em futura implantação; não promover, alterar checksum ou habilitar outOfOrder. Teste de upgrade nesta branch não prova migração conjunta com equipes.
- A publicação representa a janela, não autorização durável de escrita. R5e precisa revalidar identidade, matrícula, turma, atividade interna e questões atuais, disponibilidade e tentativa na mesma transação com locks, corrigir token pré-vínculo/WS, definir finalização e retomada. Alterações de atividade/turma posteriores podem torná-la inelegível; estado da janela isoladamente não significa acesso autorizado. R5c guard manual e divergência das projeções continuam como registrados.
- R5d não muda SubmissionSource, XP, cronômetro, gabarito, editor de questões ou regras de submissão. Sem rotas discente de realização. R5e e R5f ainda pendentes. ADR-0053 impede declarar isolamento entre professores.
- Sem merge main, deploy, alteração da VPS ou habilitação de flag. Não reconsultado Figma/Notion nesta fatia; composição deriva do editor existente. Não houve delegação Claude.

## Evidências
- Maven verify direcionado: AsyncActivityAvailabilityHttpIT, ActivityAvailabilityMigrationIT, V0122FlagsOffHttpIT, ClassroomJoinLinkHttpIT, JourneyCoreIT, ParticipantAnswerKeyIT. 346 unitários e 54 IT aprovados, zero falhas/erros/skips. PostgreSQL real e OIDC simulado. Migração a partir de V87 com dados sintéticos, checks e unicidade, cascade; esquema limpo nos testes Spring. Publicação concorrente: um 200 e um 409, uma row. Nenhuma submissão criada.
- Frontend: 731 unitários aprovados, TypeScript/build OK, lint escopado 0 erros e 2 avisos preexistentes em ArenaApp. Playwright teach-mobile-top-nav, grep I4.R5d/MOB07, 4/4 em Chromium e WebKit mobile (API simulada); larguras 320–1440 no painel. Inclui ausência de capability, confirmar/cancelar publicação, retirada por versão, navegação. CI WebKit inclui novo caso.
- CI anterior 6a373b8: backend/frontend SUCCESS; dois jobs E2E completos FAILURE. Não equivale a CI verde do novo commit. Sem homologação física ou OIDC externo.
- Parecer: GO para preparar R5e e resolver bloqueadores; NO-GO para aplicar V89 ou ativar disponibilização em ambiente real.
