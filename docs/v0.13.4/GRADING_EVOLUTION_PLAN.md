# Plano técnico — correção objetiva e revisão de gabarito

Data: 2026-11-28. Baseline: main 6fa8e8b, schema V83. Branch feature/v0135-grading-revision (nome provisório, não implica promoção da versão).
Estado: I1–I3 verificadas na primeira entrega; I4–I9 implementadas no candidato v0.13.5, validações registradas no documento da release. Nenhuma alteração de produção autorizada por este documento.

## Objetivo e limites
O sistema calcula acertos, erros e ausência de resposta; professor avalia somente pendências não determinísticas. Nota pedagógica continua independente de XP. Preservar entrega, gabarito original, rubricas próprias, feedback, vínculos externos e tentativas históricas.

## I1–I3 — fluxo de correção e recuperação de legado (sem migration)
- Recolher detalhes objetivos, manter resumo e acesso de consulta; separar critérios manuais e automáticos.
- Fila de correção somente SUBMITTED/UNDER_REVIEW; GRADED/RETURNED são consulta. Capturar a ordem da fila ao abrir uma entrega.
- Botão POST explícito para materializar correção objetiva em entregas internas antigas SUBMITTED/UNDER_REVIEW, com locks individuais e idempotência. Não usar GET mutável, não sobrescrever critérios existentes/rubrica própria, não tocar em entregas em andamento ou externas. Reportar quantidades concluídas, preparadas, preservadas.
- Atividades objetivas novas já são finalizadas no envio normal/prazo por V83. Regressão: falsas, vazias, embaralhadas, mistas, legadas, rubricas e feedback privado.
- Corrigir campo de nota manual vazio: não converter ausência em zero.

## I4–I6 — gabarito e recorreção (migration aditiva proposta V84)
- ADR específico antes de implementar. Não remover o bloqueio geral de ActivityService.update. O QuizService ao vivo usa ActivityQuestion.answerJson inclusive na avaliação e exposição de resultados históricos. A revisão da chave canônica exige snapshot imutável do gabarito por rodada (incluindo backfill explícito e preservação dos XP/eventos já emitidos), ou uma chave de correção individual separada com semântica clara. Preferir snapshot por rodada, com teste de não regressão.
- Endpoint exclusivo de prévia e confirmação de revisão de chave: IDs estáveis, validação de alternativas existentes e booleano, justificativa, versão esperada e autorização docente. Enunciado, opções, ordem, tipo e peso continuam imutáveis nesta etapa.
- Coordenar locks da atividade/início/entrega/revisão; impedir recorreção com tentativas em andamento e Arena ao vivo ativa até definir semântica de concorrência e snapshots. Evitar deadlocks; revalidar prévia ao confirmar.
- Uma transação atualiza gabarito, critérios automáticos afetados e histórico de antes/depois; recalcula notas a partir dos critérios. Preserva critérios manuais e respostas. Rubricas próprias, importações externas e avaliações legadas incompatíveis: reportar, não alterar silenciosamente.
- Notas publicadas: preservar feedback textual; mostrar aviso de revisão e data da nota corrigida; registrar histórico de pontuação e chave (incluindo notas que diminuem). Sem publicação de resultados privados; sem sync externa automática.
- Testes de concorrência, autorização/CSRF, stale preview, idempotência, rollback, múltiplas questões, ausência de resposta, notas devolvidas/publicadas e isolamento de turmas.

## I7–I9 — extensão
Anulação individual com crédito integral (inclusive sem resposta), prévia e histórico. Mudança de peso permanece bloqueada. Estatísticas sobre todas as tentativas internas enviadas. Integrações recolhidas e fila manual simplificada. Ver ADR-0095 e docs/v0.13.5.

## Gates
Typecheck, lint, frontend/backend, testes de integração com PostgreSQL, E2E Chromium/WebKit, contratos de release/restore (na migration V84), smoke e homologação física. Merge/deploy são etapas distintas; exceção de CI anterior não é autorização permanente. Critério de aceite: nenhuma confirmação individual para correção objetiva, nenhuma alteração silenciosa de nota manual, recorreção auditável e sem alteração de resposta.

## Evidências da primeira entrega

- Frontend: 657 testes aprovados, typecheck e build de produção aprovados.
- Backend: 17 testes selecionados aprovados em PostgreSQL.
- E2E: 4 testes aprovados (Chromium e WebKit), correção objetiva, fila manual, consulta recolhida, integrações e rodapés.
- Lint dos arquivos de interface: zero erros, seis avisos.
- Sem migração nesta primeira entrega; schema V83. Não certifica CI integral ou homologação física.
