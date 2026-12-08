# I4.R5c — Plano técnico e fundação de atividades assíncronas

Data: 03/12/2026. Baseline c928806, PR #205. Fontes: Notion Rodada 02 (consultada no planejamento imediatamente anterior), ADR-0101, código e testes atuais. Escopo: sete entregas autorizadas para R5c; nenhuma liberação assíncrona, nova rota de escrita, UI ou migração. ADR-0102 registra as decisões técnicas e suas limitações.

## Backlog executável e aceite
| ID | Trabalho | Arquivos / evidência | Gate |
| --- | --- | --- | --- |
| C01 | Revalidar identidade e personificação | DeviceClaimService, SessionJoinService, LinkedStudentDeclaredJoinIT, DeviceClaimRevocationOnLinkHttpIT, LegacyStudyCredentialHardeningIT | Claims revogados/recusados; conta legítima preservada; risco residual bearer pré-vínculo documentado e bloqueia ativação |
| C02 | Auditar progressão | JourneyService, JourneyStudyService, JourneyCoreIT | Distinguir regras automáticas e manuais; bloquear conclusão manual indevida; não fabricar progresso histórico |
| C03 | Contrato temporal e autorização | ActivityAvailabilityWindow, AsyncActivityAccessPolicy | UTC, [abertura, encerramento), publicação explícita, retirada, mínimo dos limites, prazo existente imutável |
| C04 | ADR de disponibilização | ADR-0102 | Alternativas, limites, API futura, transações, rollback e requisitos de ativação |
| C05 | Colisão Flyway | git ls-files; gh pr list/view | #205 V87__expand_classroom_symbols.sql, #210 V87__session_teams.sql, HEAD #210 1692c50d14e7; não alterar V87 aplicada; nenhuma migração nesta fatia |
| C06 | Feature flag | application.yml e política backend | APP_STUDENT_IDENTITY_ASYNC_ACTIVITIES_ENABLED=false; dependências OIDC/claim/study; nenhuma rota/capability ativada |
| C07 | Testes antes de escrita | ActivityAvailabilityWindowTest, AsyncActivityAccessPolicyTest, ClassroomJoinLinkHttpIT, JourneyCoreIT | Negar anonimato, papel errado, conta revogada, outra turma, janela inválida, outra tentativa, recurso externo, prazo; 404 e CSRF nas rotas ainda não implementadas; nenhuma submissão nova |

## Ordem e dependências seguintes
1. R5d. Revisar ADR-0102, resolver numeração Flyway com #210; criar persistência 1:1, política docente com ownership/CSRF e controle de versão, publicação/retirada e UI no Teach (flag OFF por padrão). Testes de banco e endpoints professor/estudante. Não expor runner até R5e.
2. R5e. Resolver identidade pré-vínculo/WS e concorrência; projetar adapter de autorização transacional, lock order, idempotência, finalização por prazo, tentativa única e preservação de evidências. Reutilizar API de domínio e runner da Arena via cliente contextual. Habilitação somente na homologação autorizada após gates.
3. R5f. Unificar projeção de progresso entre JourneyService, JourneyStudyService e AchievementService, definir semântica de RETURNED (não alterar sem decisão), marcar etapa avaliada sem depender de clique, manter bloqueio de capítulo e preview sem escrita. Auditar progressos legados inconsistentes sem backfill automático.
4. R5g. Auditoria de imutabilidade dos enunciados/alternativas e respostas; snapshot mínimo necessário nas novas tentativas, sem inventar histórico.
5. R5h. Ativos SVG oficiais e códigos estáveis, sem novo modelo de XP. Revisão visual independente.
6. R6. CI integral, autorização HTTP/CSRF e corrida de revogação em PostgreSQL, E2E com serviços reais, WCAG, conta OIDC externa e aceite físico. Backup e rollback verificados. Fechamento v0.14 não deve depender de expansão não aprovada.

## Auditoria da divergência de progresso
- JourneyService.isCompleted/ completionTimestamp consulta status de ActivitySubmission quando regra automática; não aceita RETURNED, usa updatedAt em alguns estados (timestamp potencialmente mutável).
- JourneyStudyService.project usa apenas progresso persistido e sequência/liberação docente; DTO JourneyContentView não expõe vínculo/regra. complete antes permitia gravar manualmente mesmo para regra automática, o que também alimentava conquistas. Guard de 409 aplicado; projeção automática e CTA ainda ausentes. Não declarar equivalência entre projeções nem dar aceite a R5f.
- completeOffline já exige MANUAL, CONTENT, sem Activity, com revisão/opt-in. Preservado.
- R5c preserva registros antigos, APIs da Arena, cronômetro existente e o histórico R5b. A nova política não é aplicada a endpoints legados nem é uma autorização persistente. Risco residual bearer e locks são impeditivos de escrita assíncrona.

## Estratégia de execução e qualidade
Responsabilidade: arquitetura/contrato e testes pelo supervisor; usar architecture-evolution, agentic-engineering-sdd, debugging-sistematico e release-validacao como critérios, sem carregar toda biblioteca. Nenhuma chamada adicional ao Claude neste ciclo. Próximas fatias: delegação por arquivos e contratos, revisão independente, reportar uso real, não estimar economia causal. Executar Maven unitários e IT selecionados em PostgreSQL real. Feature flag OFF não significa ausência de regressão: guard manual impacta comportamento existente e exige testes. Não rodar deploy ou merge main nesta rodada. CI anterior só backend/frontend concluídos na consulta; E2E pendentes. Não revalidado Figma, dispositivo físico, provedor OIDC externo ou carga.

## Evidências
Registro final abaixo após execução.
- Verificação final: mvn -B -ntp -Dit.test=JourneyCoreIT,LinkedStudentDeclaredJoinIT,DeviceClaimRevocationOnLinkHttpIT,LegacyStudyCredentialHardeningIT,StudentOidcRoutesIT,ClassroomJoinLinkHttpIT verify. BUILD SUCCESS; 346 unitários e 62 IT aprovados, zero falhas/erros/skips. PostgreSQL real, OIDC simulado. Teste de política habilitada construído explicitamente no ambiente de teste, com repositórios reais e principal de teste correspondente à conta criada pelo fluxo OIDC; bean real permanece OFF. Teste HTTP verifica ausência de rota e CSRF; nenhuma escrita assíncrona. Teste de conclusão manual cobre as duas regras automáticas e os dois contextos de estudo, sem conceder conquista.
- Primeira execução: 345 unitários e 49 IT; segunda tentativa de compilação do novo teste falhou por ambiguidade de assertThat com inferência genérica, corrigida por variável tipada; resultado final acima. Não somar execuções sobrepostas.
- Consulta de PRs abertos: somente #205 e #210 apresentaram migrações concorrentes, ambas V87. Sem alteração de schema. CI de c928806: backend/frontend aprovados, dois jobs E2E ainda em andamento na consulta.
- Parecer: GO para R5d documental e persistência protegida; NO-GO para ativar R5e até resolver identidade residual, persistência, locks e escrita autorizada. Sem deploy.
