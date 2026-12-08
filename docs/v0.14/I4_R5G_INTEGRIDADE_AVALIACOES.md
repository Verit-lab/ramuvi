# I4.R5g — Auditoria e integridade de avaliações

04/12/2026. Base local 9d39ed0b. Escopo: snapshots mínimos e proteção das avaliações internas; preservação dos contratos ADR-0094, ADR-0095 e ADR-0102. Sem DDL, backfill ou mudanças de flags.

## Auditoria e correção

- ActivityService já bloqueia edição estrutural (questões, chaves, pesos, ordenação individual e duração) após uso, sob lock de atividade. ADR-0095 oferece revisão explícita e auditada de gabarito com recorreção dos critérios objetivos compatíveis; snapshots de rodadas e XP histórico não são reescritos. Não substituir esse contrato por proibição absoluta de recorreção.
- Lacuna: rubrica configurada antes da entrega só era materializada quando a correção era aberta; uma substituição entre envio e primeira correção alterava a base avaliativa.
- prepareFinalizedAssessment, usado no envio normal e expiração (mesma transação do status, respostas e evidência SUBMITTED), sela os critérios configurados em AssessmentCriterion e SubmissionAssessment existentes. Conserva ID da rubrica original, título, descrição, máximo, posição; não pontua, não inicia correção nem publica feedback. O caminho objetivo sem rubrica mantém a semântica anterior, inclusive recuperação em lote. Não altera critérios já existentes.
- replaceRubric serializa alterações com início de tentativa e edição estrutural pelo lock de Activity. Repetição idêntica (incluindo escala decimal equivalente) preserva os IDs e não cria outra versão. Com rubrica configurada, recusa substituição se existir tentativa em andamento ou entrega SUBMITTED/UNDER_REVIEW sem critérios. A consulta de proteção não adquire locks de tentativa depois de consultar a atividade; evita inverter a ordem existente. O envio normal/por prazo sela critérios e status atomicamente, logo uma substituição concorrente com rubrica existente não pode observar uma entrega recém-finalizada sem seu snapshot. Caminhos de importação externa não foram homologados neste incremento.
- Permitir a primeira definição de rubrica quando não havia nenhuma é compatibilidade deliberada com avaliação aberta e entregas legadas. Não fingir que ela representa a rubrica no momento histórico da entrega. Legado pendente com rubrica existente e critérios ausentes: bloquear substituição; professor abre correção pelo caminho existente, materializando a rubrica vigente explicitamente, sem backfill em massa. GRADED/RETURNED sem critérios não são reconstruídos.
- Guard de substituição é conservador também para tentativas de outras origens. O snapshot novo se aplica apenas à origem interna ARENA (inclui Learn); nenhuma recorreção automática de externos.
- Critérios concluídos permanecem protegidos contra score direto e IA. Feedback publicado não muda quando rascunho é editado. Republicação textual explícita e revisão objetiva auditada continuam operações permitidas; não existe aqui um histórico imutável de cada versão textual do feedback. Metadados gerais da atividade continuam editáveis; não afirmar snapshot integral por tentativa. Revisar metadados de recurso/canal e política de republicação separadamente se necessário.
- Sem alterações de UI, endpoints públicos ou contrato de migrações. Mensagem de conflito explica como resolver pendências. A API de avaliação docente é a via existente, não uma interface nova.

## Evidência de regressão local

- 6 unitários (SubmissionTransactionCoreTest e BatchAssessmentServiceTest).
- 28 IT PostgreSQL (9 ParticipantAnswerKeyIT, 11 ActivityIndividualOrderIT, 8 AsyncActivityAvailabilityHttpIT). Inclui snapshots antes da primeira revisão, no-op, rubrica bloqueada com tentativa aberta, revisão auditada de chave, nota e feedback preservados, rubrica futura independente, deadline idempotente e legado sem critérios. Primeira rodada falhou em igualdade de escala BigDecimal (10/10.00), ajustado para igualdade numérica e identidade; rodada final passou.
- Contrato V92, git diff --check e sintaxe Node aprovados. Sem alterações no frontend de produção, build utilizado da base R5f.
- Teste real R5e/R5f ampliado: nova rubrica com 20 pontos após entrega e antes da correção; avaliação mantém rubrica original de 10 pontos, fluxo de nota, devolutiva, histórico e progresso continua. Execução inicial Chromium passou; WebKit completou as asserções acadêmicas, mas acusou pageerrors intermitentes de prefetch RSC em /learn/conta e /join. Não silenciar erros nem afirmar sua origem sem evidência. Resultado da reexecução registrado abaixo.
- Suite integral, concorrência sustentada, OIDC externo, dispositivos físicos e CI remota ficam no fechamento. Não implica aprovação para release/deploy.

Próximo: I4.R5h — refinamentos do Learn e revisão de UX dos estados acadêmicos. Auditoria geral I6/I7 permanece conforme LOCAL_CONSOLIDATION.md.

Reexecução final: 2/2 Chromium e WebKit, 23,64 s, sem pageerrors, BUILD SUCCESS. Intermitência anterior não foi isolada; permanece pendência de confiabilidade do teste/ambiente. Total de 36 testes distintos aprovados (6+28+2), sem somar repetições.
