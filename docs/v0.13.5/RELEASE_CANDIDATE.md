# v0.13.5 — Correção objetiva e recorreção auditável

Candidato a partir de main 6fa8e8b e entrega b63c355. Migração V84. ADR-0095.
O pacote reúne I1–I9; testes e aceite de produção são gates distintos. Não é autorização de implantação.

## Operação
Editar atividade > Questões > Gabarito e recorreção > selecionar questão > mudar alternativa ou anulação > visualizar impacto > justificar > salvar e recorrigir turma. O painel de entregas oferece correção de legados, consulta de finalizados e estatísticas de tentativas internas. Consultar histórico de chave e notas por aluno no editor.

## Limites explícitos
Uma questão por revisão; sem recorreção durante tentativa interna aberta; até 2.000 tentativas; somente critérios automáticos compatíveis; mudança de peso/enunciado/alternativas bloqueada após uso; sem recálculo de XP ou sincronização externa. Anulação só individual, crédito integral. Rubricas e avaliações legadas incompatíveis preservadas. Reversão da anulação pode ser bloqueada se a resposta legada não for determinística. Histórico de rodadas antigas usa chave presente no backfill.

## Gates
Contrato V84 e backup/restore atualizado. Manter NO-GO até evidências de CI oficial, homologação física, auditoria e recuperação representativa. Após uso da revisão, binário V83 não é rollback semântico válido; preferir correção forward e plano específico de recuperação.

## Evidência local de desenvolvimento
- 657 testes frontend e tipagem aprovados; builds Docker frontend/backend concluídos.
- 34 testes selecionados de backend aprovados, incluindo V84, preservação de respostas, notas manuais, publicação, recorreção e gabarito histórico de rodadas.
- 4 testes E2E aprovados em Chromium/WebKit (fila manual, revisão, recorreção, anulação, histórico, estatísticas, abertura atualizada do editor e layout responsivo).
- 82 testes operacionais e contrato histórico V84 aprovados.
- Restauração de backup sintético populado com quatro revisões de chave e quatro registros de notas, checksum e verificação do contrato V84 aprovados em PostgreSQL 17. Não equivale a restore de produção.
- Lint direcionado: zero erros, seis avisos nos componentes analisados. CI oficial e homologação física pendentes.
