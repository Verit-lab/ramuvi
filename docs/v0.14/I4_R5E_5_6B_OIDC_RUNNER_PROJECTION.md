# I4.R5e.5b–6b — Adaptador OIDC e projeção compartilhada

Data: 2026-12-03. Base remota 933db55 e patch local R5e.5–7a preservado. Escopo L3/A2, execução Claude Code supervisionada. Referências: ADR-0102/0103, I4_R5E_ASYNC_RUNNER_IMPLEMENTATION.md e I4_R5E_5_7A_SUBMISSION_TRANSACTION_CORE.md. Não constitui abertura de escrita assíncrona nem conclusão integral de R5e.

## Entregas e decisões

- ParticipantActivityProjection extrai os DTOs, ordenação individual, conversão de alternativas HMAC por tentativa e projeção de feedback publicado de ParticipantSubmissionController. Arena mantém rotas, contratos JSON e expiração legada fora da projeção. Projeção não expira ou escreve. O chamador deve autorizar o proprietário; verificar atividade não equivale a verificar titularidade.
- VerifiedStudentActivityRunnerService interno: start, save, delete, submit, paste. Nenhuma rota HTTP nova. Autorização deriva identidade e matrícula exclusivamente do principal OIDC e consultas persistidas. Serviço exige nova transação de escrita; recusa participação em transação externa para evitar entidades JPA previamente carregadas. Start sob Activity lock preserva tentativa única/prazo persistido; flush e refresh após lock. Mutações reusam núcleo MANDATORY e serviços existentes; não invocam REQUIRES_NEW. lockOwnAttempt escopa tentativa 1 interna da própria matrícula, permitindo idempotência de envio apenas em status efetivamente submetido e submittedAt não nulo.
- Revalidação da janela antes da mutação e ao terminar o processamento. Se fechar durante o comando, abortar a transação. Não garante commit anterior ao prazo; decisão de segurança conservadora ainda requer aceite pedagógico em E7b. Retirada concorrente é serializada pelos locks; antes de autorizar, janela fechada/retirada = 404; durante comando = 409. A retirada não altera os deadlines existentes. Retry de submit idempotente exige janela vigente; após fechamento, recuperação pelo histórico publicado, não por reabertura implícita. Esta última experiência ainda precisa de integração de UI.
- Revisão independente: restringir tentativa número 1; rejeitar transação externa e estado incompatível com submit; revalidar janela no fim; não ocultar erro interno com causa em paste. Flush e refresh de submissão antes de projeção após mutação: PostgreSQL persiste timestamp em microssegundos, evitando diferença entre primeiro submit e retry. Preservadas as regras de correção, nota publicada, itens/evidências, XP e fonte ARENA. Sem novo schema, flags, frontend ou endpoint.

## Validação

Comando: mvn -B -ntp -Dit.test=AsyncActivityAvailabilityHttpIT,ActivityIndividualOrderIT,ParticipantAnswerKeyIT,LiveMemberJoinHttpIT,LearningEvidenceIT,V0122FlagsOffHttpIT verify.

- Primeira execução: 352 unitários passaram; falha no IT de igualdade exata do timestamp após retry de submit (nanos do objeto vs micros persistidos). Corrigida causa, não enfraquecida a asserção.
- Execução final: BUILD SUCCESS, 352 unitários + 39 IT, zero falhas/erros/skips. PostgreSQL 17.11 isolado, OIDC simulado; HTTP real da Arena e métodos internos do novo runner. Testes: mesmas tentativa, prazo e alternativas opacas nos dois contextos; IDs originais/gabarito/feedback privado ausentes; negar alternativa de outra tentativa e valor original; isolamento de matrícula/turma; guardar/excluir resposta e colagem; idempotência de envio/avaliação/evidência; impedir escrita após envio, retirada ou revogação; rejeitar transação externa; flag OFF; conflito NOWAIT com Arena mantendo Activity lock e retomada após commit; expiração e sweep sem repetir SUBMITTED. Não equivale a E2E do Learn.
- git diff --check PASS. Frontend e migrações inalterados nesta fatia. A ordem V88/V89/V90 conjunta permanece não validada; #210 OPEN em 1692c50 com V87__session_teams.sql. CI de 933db55 no #205: backend/frontend FAILURE, E2E SKIPPED; causa não comprovada. CI do patch local NOT_RUN. Sem commit/push, merge ou deploy.

## Telemetria e skills

Claude Code 2.1.332, Sonnet (telemetria claude-sonnet-5-5), esforço medium, max-turns 16, budget 0.85 USD, ferramentas Read/Edit/Write/Glob/Grep, MCP estrito. Resultado success; duração 101721 ms; num_turns reportado 18; input 10, cache creation 50209, cache read 101186, output 17503 (3997 thinking incluídos), agregado 168908; custo de tabela US$ 0.3860046. Quatro arquivos de produção delegados, sem testes pelo Claude. Supervisor corrigiu desvios e executou regressão. Skills: princípios selecionados de architecture-evolution 0.2.1, agentic-engineering-sdd 2.2.0-draft.2 e context-token-engineering 0.2.0, mais debugging-sistematico e release-validacao na supervisão, versões/fingerprints registrados na fatia anterior; sem instalação ou alteração global. Sem comparação experimental, não atribuir economia causal. Backup local do diff e arquivos untracked da fatia anterior criado antes de delegar.

## Próximos gates

- E6b restante: validar concorrência simultânea de IDs de itens entre transações; autorização atômica de escrita no contexto legado que compartilha as tentativas; avaliar contenção por atividade e custo de locks/consultas adicionais.
- E7b: fechar decisão pedagógica de encerramento e retirada para tentativa preexistente da Arena, deadline, respostas confirmadas e recuperação após perda de conexão; teste concorrente sweep/submit (não apenas sweep sequencial), revogação durante mutação e rollback. Não prometer atomicidade universal nem que todo commit ocorre antes do prazo.
- E5–7c: endpoint de conta CSRF, adapter frontend e runner comum apenas após gates. Feature flag OFF por padrão, nenhuma ativação real nesta fatia. E8: E2E real, segurança, carga, CI, migrações integradas e homologação física.

Parecer: GO_CONDITIONAL para E7b e fechamento das lacunas E6b. NO_GO para endpoints de escrita, merge ou implantação. Notion/Figma não reconsultados nesta fatia, referência primária no repositório.
