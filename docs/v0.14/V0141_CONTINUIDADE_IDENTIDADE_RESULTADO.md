# v0.14.x — Continuidade de identidade: resultado consolidado (06/12/2026)

As seções seguintes preservam o relato da primeira sessão Claude. O checkpoint final ao fim deste documento prevalece sobre os estados intermediários (inclusive testes ainda não executados e frontend ausente).

Baseline e8216454. Referência: ADR-0105 e `V0141_PLANO_TECNICO_CONTINUIDADE_IDENTIDADE.md`. Não declara GO institucional nem altera o gate v0.14.0.

## Estado por incremento

| Inc. | Estado | Resumo |
|---|---|---|
| I01 | **Bloqueado (nenhuma rota mutante criada)** | Ver abaixo. |
| I02 | **Parcial** (somente leitura backend) | `GET /api/student-account/access-methods`. UI `/learn/conta`, CTA e remoção **não** feitos. |
| I03 | **Runbook documentado; pendente decisão humana** | Ver abaixo. |
| I04 | **Implementado (um defeito corrigido) + residuais** | Ver abaixo. |
| I05 | **Parcial: nenhum teste executado** | Maven exigiu aprovação interativa no ambiente; nada foi rodado. |

## I01 — por que está bloqueado
O fluxo exige: reautenticação da origem com `max_age=0` e `auth_time` verificado, segundo callback OIDC com registro/repositório de authorization request **separado** do login normal, intent atômico de uso único vinculado a state/sessão/conta/fase, e confirmação POST+CSRF. Isso pede uma `SecurityFilterChain` ou `OAuth2LoginAuthenticationFilter` dedicados, com `OidcUserService` que não chame `provisionVerifiedIdentity`, mais fixtures de IdP sintético assinado para dois callbacks. A cadeia atual (`SecurityConfig.java`, `oauth2Login` único, base URI `/api/student-oidc/*`) usa um único repositório de requests em sessão; reusá-lo para a segunda prova permitiria que o callback normal consumisse o state e provisionasse conta órfã. Não foi possível demonstrar o fluxo seguro completo dentro do orçamento e sem poder executar testes. Conforme o plano: **nenhum endpoint de início/confirmação foi exposto, nenhuma flag criada.** `linkVerifiedOidcIdentity` continua interno (ADR-0105). Lacunas: suporte de `max_age`/`auth_time` por Google e Microsoft ainda não verificado (fail closed obrigatório); migration não necessária (V68 basta), mas o intent precisa de armazenamento — preferir objeto em memória/sessão assinado ou tabela (esta exigiria justificativa antes de migration).

## I02 — o que existe
- `StudentAccountService.listAccessMethods(issuer, subject)`: resolve a conta pela identidade OIDC **atual** (mesmas checagens de conta/aluno ativos) e lista as identidades OIDC da conta. Retorna `provider` (google/microsoft/other), `active`, `current`, `linkedAt`. Sem issuer, sub ou IDs.
- `GET /api/student-account/access-methods` (autenticado STUDENT, `no-store`, 401 sem identidade ativa). Capabilities fixas `canLink=false`, `canRemove=false`: não oferecer ação inexistente.
- **Remoção adiada**: falta prova fresca da identidade atual e garantia de alternativa realmente controlada (depende de I01). Sem ação falsa.
- Pendentes: UI em `/learn/conta`, estados carregando/erro, testes mobile/desktop, lint/typecheck/build do frontend (frontend não alterado).
- Teste: `StudentAccountFoundationIT.accessMethodsListsOnlyOwnAccountIdentitiesWithoutExternalIds` (**não executado**, requer Postgres/Testcontainers).

## I03 — runbook de recuperação supervisionada (sem bypass, sem merge)
Cenários: (A) credencial institucional desativada sem alternativa vinculada; (B) o aluno criou duas contas independentes.
1. Atendimento registra o pedido; **nome, e-mail, domínio, ID de roster ou convite não autorizam nada**.
2. Responsável pela instituição/titular dos dados comprova titularidade por meio humano/institucional próprio e autoriza por escrito. Sem prova de ambas as partes: encaminhar ao responsável, **sem alterar dados**.
3. Inventário somente leitura por conta: matrículas, XP, jornadas, entregas, biblioteca, vínculos externos (`external_student_link`) e conflitos (mesma turma/atividade nas duas contas).
4. Professor não faz recuperação nem altera privilégio docente. Nenhum endpoint de merge ou troca de identidade existe e nenhum será criado aqui.
5. Migração de titularidade ou fusão exige ADR e aceite próprios. O sistema hoje **não** suporta recuperação automática; não prometer.
Status: **pendente de decisão humana** (responsável, instituição, prazo).

## I04 — auditoria de importação Teams/Classroom
- **Defeito demonstrado e corrigido**: em `MicrosoftSubmissionImportService.importDelivered`, o retorno idempotente (vínculo existente por connection + `externalSubmissionId`) devolvia a entrega local sem validar `classroomLinkId`/`activityLinkId`. Agora exige que o vínculo de atividade informado exista, pertença à mesma conexão e turma e seja o mesmo do vínculo da entrega; caso contrário `IntegrationNotFoundException`, sem tocar entregas.
- Testes adicionados em `MicrosoftSubmissionImportServiceTest`: `idempotentReturnIsScopedToConnectionClassroomAndActivity` (atividade, turma e vínculo divergentes) e `repeatedImportInTheSameContextReturnsExistingSubmissionWithoutDuplicating` (**não executados**).
- Concorrência: V26 tem `uk_external_submission_external (connection_id, external_submission_id)` e `uk_external_submission_internal (connection_id, submission_id)`. Duas importações simultâneas não gravam duplicata de vínculo; a perdedora falha por violação de constraint e a transação reverte a entrega local. **Residual**: a perdedora recebe erro, não o retorno idempotente (aceitável; não testado em IT com concorrência real).
- Sem ampliação de escopos/tokens do aluno; login OIDC segue separado de OAuth delegado docente. Google: discovery existente apenas, sem importação de entregas; paridade com Teams não afirmada. Nenhuma API real chamada.
- Política operacional a aprovar pelo titular/instituição: registros autorizados com origem/status/instante de sync; retenção, prazo e base legal; sem cópia de anexos; conexão revogada interrompe sync e preserva histórico local conforme autorização. Critérios para importação futura: consentimento e escopo institucional, base legal, licença, retenção e teste com fixtures sintéticas.

## Verificação (honesta)
- Nenhum comando Maven/npm foi executado (requer aprovação). Os três testes novos e as alterações Java **não foram compilados**. Executar antes de commit:
  `mvn -o test -Dtest=MicrosoftSubmissionImportServiceTest` e `-Dtest=StudentAccountFoundationIT` (stack isolada conforme memória do projeto).
- Alterações: `StudentAccountService.java`, `StudentOidcAccountController.java`, `MicrosoftSubmissionImportService.java`, dois arquivos de teste e este documento. Sem dependências, migrations, flags ou frontend.

## Ainda externo
Registro Entra, callback HTTPS real, autorização de TI, privacidade/retenção, pilotagem física e teste de perda de conta.


## Checkpoint final — duas sessões Claude e verificação do orquestrador

- Baseline e8216454. Claude Code local 2.1.332, Sonnet, inferência hospedada. Sessão 1: exit 0, 104176 ms, US$0,4108238 equivalente; sessão 2: exit 0, 97522 ms, US$0,389463 equivalente; total US$0,8002868 equivalente (não comprova cobrança adicional). Sessão 1 não executou Maven por restrição de permissão, sessão 2 recebeu somente ferramentas de edição/leitura. Testes executados pelo orquestrador; não atribuir ao Claude verificação que ele não realizou. Não houve uso de CI remota.
- I01 permanece NÃO IMPLEMENTADO: nenhuma rota pública de mutação, flag ou callback novo. Especificação do adapter separado e 21 cenários em `V0141_I01_DECISAO_SEGURANCA_E_ESPECIFICACAO_ADAPTER.md`. Confirmar `auth_time` recente em token assinado; ausência/antiguidade recusa. Google documenta que não suporta solicitação de reautenticação; não confundir seleção de conta, `prompt`, `iat` com reautenticação. Piloto de claims/configuração necessário. Exigir prova fresca também do alvo conforme política aprovada antes de habilitar, especialmente em dispositivo compartilhado; não presumir que a simples sessão Google com SSO seja suficiente. O adapter pode ser construído/testado localmente sem credenciais reais; foi adiado nesta rodada por complexidade e falta de prova completa, não por impossibilidade técnica demonstrada. Desenho de armazenamento/consumo atômico ainda a fechar.
- I02 leitura CONCLUÍDA no escopo local: GET `/api/student-account/access-methods`, no-store, role STUDENT, consulta única que valida credencial e conta ativas e aluno não anonimizado; resumo por provedor, estado atual/revogado, data. Revisão do orquestrador incluiu somente accountId interno da própria conta já retornado por `/session`, nunca issuer/sub/ID externo, para descartar resposta cross-account mesmo em troca ABA. Frontend compara proprietário, revalida sessão e provedor, rejeita payload incompatível e não mostra CTAs de vínculo/remoção. Compatibilidade 404; 401/403 encerram vista. Remoção/revogação pública não implementada. Sem mudanças na landing.
- I03 runbook documentado, sem recuperação automática, fusão ou bypass. Autoridade institucional e comprovação humana pendentes. Não prometer transferência de históricos.
- I04 corrigido: escopo do retorno idempotente Teams por conexão/turma/atividade; testes de reimportação e divergência aprovados. Não se comprovou concorrência real da importação; constraint única preservada. Nenhuma ampliação de escopos, chamada real externa ou importação de anexos. Classroom discovery permanece sem paridade de entrega comprovada. Política de retenção a aprovar, não inventar prazo/base legal.
- I05 verificação dirigida concluída para o código desta rodada: 11 unitários Java + 19 IT PostgreSQL (13 Foundation, 1 AccessMethods HTTP com FakeOidcProvider assinado, 1 Microsoft redirect, 4 OIDC routes), total 30/30. Primeiro ensaio 28 PASS anterior à revisão do contrato não somado. HTTP confirmou 401 anônimo, 403 docente, 200 aluno com no-store e sem issuer/sub, mesma conta pelo login alternativo após vinculação interna, revogação local da credencial anterior. Não é duplo callback de vinculação real. Frontend lint/typecheck/build e 20/20 Playwright (10 Chromium, 10 WebKit mobile, 13,1 s, 1 worker, 0 retry; APIs mockadas). Sem novas migrations/dependências. Processos próprios encerrados e porta 3324 livre.
- Logs: `/tmp/ramuvi-v0141-claude-final-java.log`, `/tmp/ramuvi-v0141-claude-{lint,type,build,browser}.log`; telemetria/saídas privadas em `$HOME/.cache/ramuvi-evidence/v0141-claude-identity/`. Não divulgar logs brutos. Testes dirigidos, não gate integral.

**Decisão: NO-GO para habilitar vinculação pública/contas institucionais reais.** Read model e correção de importação validados localmente. Próxima fatia única: implementar adapter OIDC dedicado com intent atômico e dupla prova, flag OFF; executar 21 cenários e revisar capacidade de autenticação fresca por provedor. Recuperação sem prova e fusão ficam fora de execução automatizada. Registro Entra, credenciais provisionadas com segurança, callback HTTPS, autorização de TI, retenção e piloto físico continuam externos. Preservar v0.14.0 e seus gates, sem push/deploy/alteração de flags. Não abrir outras frentes.

## Checkpoint posterior — I01 implementado (06/12/2026)

Na rodada seguinte, Claude implementou o adapter isolado e o orquestrador adicionou confirmação vinculada a UUID, defesa contra troca de sessão, invalidação no logout e a interface condicionada a capability. Evidências e lacunas em `V0141_I01_DECISAO_SEGURANCA_E_ESPECIFICACAO_ADAPTER.md`, seção Checkpoint. Validação final 36/36 Java (6 unit + 30 IT) e 20/20 Playwright. I01 fluxo local implementado e dirigido aprovado, flag OFF, matriz integral/IdPs reais pendentes; I02 leitura + vinculação implementadas, remoção pendente; I03 runbook concluído; I04 escopo local anterior preservado; I05 dirigido aprovado, aceite final pendente. NO-GO para ativação. Sem deploy. Não repetir testes verdes sem mudança de escopo.

## Checkpoint final — remoção e encerramento funcional local

I01/I02 implementados (vinculação e revogação de outra credencial com dupla prova OIDC), I03/I04 preservados, I05 dirigido aprovado. 44 casos Java distintos, 24 Playwright, lint, TS, build e Compose OK, sem migration/dependência. Ver documentação e matriz reconciliada em V0141_I02_REMOCAO_SEGURA_CHECKPOINT.md. Desenvolvimento funcional encerrado, NÃO-GO para habilitar; itens parciais de segurança e homologação externa devem ser tratados como gates de ativação, não ampliação de funcionalidades. Sem push/deploy/CI, configuração real, recuperação automática ou merge de contas.
