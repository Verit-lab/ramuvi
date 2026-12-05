# I7.2c.2b — Fatia 05: inventário MVC e privacidade de falhas

05/12/2026. Base f9e39ac0. Prompt mestre I7_EXECUCAO_SUPERVISIONADA.md. Skills locais lidas: architecture-evolution 0.2.1, ai-native-software-engineering 0.1.0, agentic-engineering-sdd 2.2.0-draft.1, context-token-engineering 0.2.0, debugging-sistematico, release-validacao, arena-dev-uiux e handoff-projetos (experimentais/em validação; não certificação). Sem copiar instruções privadas. Risco L2, edição e commit locais no escopo autorizado.

## Delegação e revisão
Claude Code 2.1.332 executou tarefa SEC-10 com Read/Glob/Grep/Edit/Write, sem shell/Git/MCP, e encerrou com código zero. Criou tratamento de falha interna em IntegrationApiExceptionHandler e testes de RequestIdFilter e IntegrationApiExceptionHandler. Supervisor encontrou uma falha importante no patch: a exceção completa ainda era enviada ao logger, inclusive a causa com canários de dados privados. Corrigida em ambos os advices com InternalFailureLog, que mantém tipo, tipo da causa profunda (travessia limitada), localização de código e correlação MDC, sem mensagem, stack bruto ou corpo do provedor. Não omitir falha. Preserva 409 de domínio sem causa, 400 conhecido e demais códigos; falha interna com causa passa a 500 genérico também no advice de integração. Não refatorar todos os serviços ou modificar a precedência dos advices sem testes específicos.
RequestIdFilter já validava caracteres/tamanho e limpava MDC; mantido. Testes não demonstram que um ID sintaticamente válido não contém segredo escolhido pelo cliente. O filtro não é DLP.

## Inventário de autorização
Teste de mapeamento real Spring em SecurityAndMigrationIT: 41 rotas MVC obrigatórias abrangidas pelas exceções de papel público no filtro, mais três opcionais por flags (provedores e prévias de compartilhamento). Método + padrão explícitos, não aceita novo mapeamento sem entrada revisada. Contrato cobre a configuração testada; não garante cobertura de outros perfis, filtros OAuth, handshake WS, HEAD implícito ou futuras mudanças na SecurityConfig. É uma trava de revisão, não autorização em runtime.

| Família | Autoridade / limite |
|---|---|
| health, auth/csrf, auth/login | readiness mínima; login com CSRF e rate limit |
| join code / device | código e claim conforme serviço; não confundir código de sessão com identidade verificada |
| join activities, quiz, confidence, learning-check, journeys, material | token contextual; escopo da sessão e participante, matrícula/identidade; gravações das dinâmicas com revalidação transacional |
| learn/profile, journeys, achievements, live | X-Study-Token; claim de estudo, descoberta live aceita claim live; bootstrap antigo 410 |
| projector | código ativo, publicação/grant e asset referenciado; canal com revalidação |
| share preview | token POST, limitação, conta OIDC quando exigida, no-store/noindex |
| student-account | ROLE_STUDENT, conta verificada e escopo de negócio; providers opcional público |
| demais /api | ROLE_TEACHER e CSRF, modelo docente global sem isolamento institucional |

SEC-07: leitura de chamadas em produção mostrou voteAuthenticated, submitAuthenticated, answerAuthenticated nos adaptadores Enquete/Nuvem/Quiz/Learning Check; métodos por UUID ainda usados em testes de caracterização, sem chamador de transporte encontrado nessa inspeção. InteractionResponseService.submit tem chamadores legítimos nos três shadow services e LearningCheckService. Não apagar APIs internas sem migrar testes e comprovar contratos. Ainda falta inventário integral de todos os comandos e cenários negativos por papel/flag.

## Evidências
Primeira rodada 8/8 unitários + 6/6 IT; rodada ampliada final 8/8 unitários + 29/29 IT PostgreSQL: SecurityAndMigrationIT 7, AsyncActivityAvailabilityHttpIT 8, LibraryShareHttpIT 13, IntegrationPersistenceMigrationIT 1. BUILD SUCCESS, sem falhas, erros ou skips. 37 casos distintos; não somar reexecuções. Canários sintéticos de credencial/PII ausentes dos dois handlers e logs testados. Teste do request ID rejeita caracteres não permitidos e tamanho e confirma cleanup. Logs locais /tmp/ramuvi-i7-claude-sec10.log, /tmp/ramuvi-i7-supervisor-privacy.log e /tmp/ramuvi-i7-supervisor-privacy-final.log. Não testado contra provedores externos reais.
Não constitui auditoria completa de PII: outros logs de aplicação, access logs proxy, logs de terceiros/ORM, URLs, retenção e exportação exigem revisão. Não declarar todo SEC-10 ou SEC-01 encerrado. SEC-06 permanece decisão sobre modelo docente. Gate V92/NO-GO preservado. Sem mudanças de API além da classificação de falha interna, schema, flags, infra ou dependências. GitHub e VPS inalterados. Próximos: gate técnico integral, resolver regressões comprovadas, completar I7.2d/OPS/PERF/aceite.
