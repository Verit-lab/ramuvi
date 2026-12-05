# I7.2c.1 — Autorização transacional das dinâmicas

Base 979de58f. Incremento local de segurança, sem alteração de API pública, schema V92, flags, interface, deploy ou escopo de produto.

## Problema e decisão

ADR-0103 documenta a lacuna entre validação de credencial no WebSocket e execução de comandos legados. Nuvem e Enquete recebiam apenas participantId no serviço de escrita; Buzzer validava o token antes de adquirir o lock da rodada. Uma revogação concorrente podia invalidar a autorização antes da gravação.

- SessionJoinService.lockInteractionParticipant exige transação existente (MANDATORY). A consulta resolve participante pelo hash da credencial e sessionId, com sessão, turma, matrícula e aluno ativos e aluno não anonimizado. FOR UPDATE NOWAIT em participante/aluno, FOR SHARE NOWAIT em sessão/turma/matrícula. Se a origem for legada, rejeita qualquer conta vinculada; se membro, exige identidade OIDC não revogada e conta ativa correspondente, com FOR SHARE NOWAIT em identidade/conta. Conflito 55P03 retorna 409 e aborta a transação; sem retry automático.
- A ordem escolhida mantém o lock existente da rodada antes da revalidação de autorização. Isso serializa respostas da mesma rodada e evita aguardar, mantendo o lock da rodada, por uma revogação/encerramento concorrente. Não implica ausência global de deadlocks nem SLA de carga. O lock de aluno também impede vinculação concorrente pela FK.
- WebSocket usa voteAuthenticated e submitAuthenticated, com token obtido de atributo do servidor. Buzzer.press usa a mesma fronteira. O núcleo de gravação de voto/palavras é compartilhado com os métodos internos legados baseados em UUID, mantidos por compatibilidade dos testes; não possuem chamador de produção identificado nesta inspeção. Não devem ser expostos como adaptadores de transporte.
- Não muda semântica de código de ingresso/validade de sessão, critérios de presença, visibilidade dos resultados, idempotência, normalização, limite de palavras ou ordem oficial. Eventos continuam após commit.
- Não estende a garantia a Quiz, Learning Check, confiança, outros comandos HTTP/WS, projeções de leitura ou credenciais que possam voltar a existir após restauração de backup. Não modifica o gate operacional.

## Evidência

- Primeira rodada: 10 testes unitários de WebSocket + 23 integrações PostgreSQL 17.11, sem falhas.
- Rodada final: 10 unitários + 32 integrações PostgreSQL (RealtimeConcurrencyIT 8, PollIT 3, WordCloudIT 8, PollInteractionShadowIT 2, WordCloudInteractionShadowIT 3, AsyncActivityAvailabilityHttpIT 8). BUILD SUCCESS; sem erros, falhas ou skips. Os 33 casos da primeira rodada são subconjunto da segunda.
- Três cenários novos de integração: credencial de outra sessão, liberação/rotação e idempotência; matrícula em transação concorrente (409 antes de commit, 403 após, zero respostas); vínculo de conta, membro legítimo e revogação de identidade OIDC. Fixture de identidade persistida sintética; não é autenticação real de provedor externo. Teste unitário de transporte Nuvem passou a verificar encaminhamento do token e rejeição pós-revogação.
- Contrato V92 e git diff --check aprovados. Nenhuma nova migração. Logs /tmp/ramuvi-i72c-interactions.log e /tmp/ramuvi-i72c-interactions-final.log.
- Testes de backend direcionados, não suite integral nem homologação de navegador. Não reexecutados os E2E pendentes de I7.2b nesta fatia. Não afirmar aprovação operacional.

## Próximas frentes

I7.2c.2: autorização contextual dos comandos restantes e concorrência de encerramento/reconexão; medir impacto dos locks em carga sustentada antes de promover. I7.2c.3: contrato de recuperação pós-rollback e restore cifrado/offsite. age continua indisponível; não instalar ferramentas, gerar chaves reais, acessar backup de produção ou operar credenciais sem escopo aprovado. Manter NO-GO até validação operacional independente. I7.3: baseline completo no SHA limpo e regressão E2E. Sem GitHub, Notion, Figma ou VPS nesta fatia.
