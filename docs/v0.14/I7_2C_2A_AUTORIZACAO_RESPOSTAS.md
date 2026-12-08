# I7.2c.2a — Autorização transacional de respostas e autopercepção

Base 140bed45. Continuidade local da auditoria de segurança I7.2c.1. Sem mudança de schema, dependências, payloads ou flags.

## Contrato e implementação

- Quiz, Learning Check e confiança usam entradas autenticadas em seus serviços transacionais. Pré-validação indexada por credencial corrente antes de adquirir locks de rodada; a pré-validação não autoriza a escrita.
- Reutiliza SessionJoinService.lockInteractionParticipant após lock de rodada (Quiz preserva ordem session → round quando Teams habilitado). Confere sessão, turma, matrícula, aluno, origem da credencial e identidade OIDC corrente; bloqueios NOWAIT, conflito 409, rollback da transação. Sem retry automático.
- Controllers POST repassam token, não um UUID de participante previamente validado fora da transação. Métodos internos por UUID permanecem para compatibilidade dos testes e não devem ser usados por transportes. Leituras GET não mudaram. Código de ingresso continua validado no controller.
- Credencial inválida nas três rotas passa a retornar 403 (antes 400); conflito de autorização concorrente retorna 409. Frontend atual trata erros pela mensagem; não revalidado em browser neste incremento. Não expor detalhes da rodada a credencial inválida.
- Reutiliza núcleos de gravação; respostas anteriores preservadas se rejeitadas. Não muda avaliação, XP, evidência, confidencialidade de gabaritos ou semântica de idempotência.
- ADR-0103 permanece referência. Não implica autorização atômica de todo o sistema, ausência global de deadlocks ou revogação de frames em trânsito. Reconexão/encerramento e demais adaptadores ainda precisam de auditoria específica.

## Evidência

- Primeira rodada: 4 unitários aprovados; 26 integrações aprovadas, 1 erro na fixture de LearningCheckJoinIT (coluna run_id deveria ser interaction_run_id). Corrigida somente a fixture; adicionada pré-validação de credencial ao código antes da rodada final.
- Rodada final: 4 unitários InteractionResponseServiceTest e 41 integrações PostgreSQL (SessionTeamsHttpIT 5, LearningCheckIT 5, LearningCheckJoinIT 4, QuizInteractionShadowIT 1, ParticipantAnswerKeyIT 9, QuizIT 6, QuizJoinIT 3, RealtimeConcurrencyIT 8). BUILD SUCCESS, zero falhas/erros/skips. Não somar as rodadas.
- Novos casos HTTP: token de outra sessão, liberação/rotação, matrícula concorrente (409 antes de commit, 403 após), preservação de resposta e confiança já gravadas, rejeição de token inválido mesmo para rodada inexistente. Regressão de equipes inclui cenários de carga existentes, não mede custo novo de Quiz/Learning Check sob carga prolongada.
- Contrato v0.14.0 V92 e git diff --check aprovados. Logs /tmp/ramuvi-i72c2-tests.log e /tmp/ramuvi-i72c2-final.log. Maven direcionado, não suíte integral, não E2E.

## Próximo gate

I7.2c.2b: revisar corrida de conexão/desconexão/encerramento e comandos de identidade restantes; homologar troca de identidade e reconexão. I7.2c.3: recuperação segura e credenciais pós-rollback, criptografia e offsite. I7.3: baseline integral e regressão em SHA limpo. Lousa nativa e landing criativa continuam fora deste incremento. NO-GO de release; sem push, main, CI remota, deploy, Notion ou Figma.
