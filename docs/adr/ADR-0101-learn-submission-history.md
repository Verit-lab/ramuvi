# ADR-0101 — Histórico de entregas e devolutivas no Learn

Status: aceito para homologação (I4.R5).
Data: 2026-12-03.

## Contexto
O acesso ao runner de atividades depende de uma sessão Arena e da credencial de participante. Depois do encerramento, o aluno perde o caminho de consulta às devolutivas. A atividade pertence à turma, enquanto a entrega pertence à matrícula. Uma sessão Arena não constitui autorização para iniciar novas tentativas assíncronas.

## Decisão
- Expor GET /api/student-account/study/submissions?page=0, com as flags de estudo por conta já existentes, ROLE_STUDENT e resolução de issuer/subject ativo para Student no servidor. Sem tokens de dispositivo/participante, studentId fornecido pelo cliente ou identificadores de matrícula usados como autorização.
- Somente entregas internas ARENA já enviadas, da matrícula ativa do aluno em turma ativa. Excluir tentativas em andamento, importações e registros externos. Consulta read-only em REPEATABLE_READ, sem iniciar, reabrir ou alterar entrega; ordenação por submittedAt/id, 25 registros por página e limite de página. Cache-Control private/no-store.
- Compartilhar PublishedSubmissionFeedback com ParticipantSubmissionController para proteger rascunhos, anotações, comentários internos, critérios individuais e gabarito. Nota agregada somente quando completa e publicada explicitamente, com status GRADED/RETURNED. Não reproduzir questões/respostas no histórico desta fatia, pois enunciados e alternativas podem mudar após a tentativa.
- Acesso contextual Minhas entregas no Início, condicionado ao vínculo e capability submissionHistory (derivada das flags existentes). Quatro destinos primários preservados. Sem armazenamento persistente, sem fallback para outra identidade, sem mudança no esquema ou nas regras de avaliação.
- A revogação ou desativação da matrícula/turma impede novas consultas, não apaga dados e não retroage sobre uma resposta já exibida. Histórico após término da sessão é distinto de acesso após desativação da turma.

## Próxima fatia (não autorizada automaticamente por esta decisão)
Definir disponibilização assíncrona explícita pelo professor (estado editorial, janela/prazo, vínculo à turma, revogação, sem reiniciar relógio da tentativa, sem duplicar submissão ou XP). Reusar regras e runner existentes por um contexto autorizado de conta, com CSRF e testes de isolamento/concorrência; não gerar tokens de participante. Integração contextual a Jornadas só após definir vínculo e regra de conclusão, sem assumir que entrega equivale a conteúdo concluído. Pacotes de insígnias seguem trilha separada de identidade visual. Não criar migração ou abrir atividades por padrão nesta fatia.

## Evidências
335 testes unitários backend, 52 IT direcionados (PostgreSQL real, provedor OIDC simulado), 730 unitários frontend, 10 E2E Chromium/WebKit com APIs simuladas; typecheck/build/lint escopado aprovados. Teste HTTP verifica acesso sem sessão Arena, duas contas, rascunho/nota não publicados, publicação, paginação básica, matrícula revogada e leitura idempotente; ParticipantAnswerKeyIT preservado. Não representa auditoria integral, prova de carga, teste físico ou OIDC externo real.
