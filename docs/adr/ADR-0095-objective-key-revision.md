# ADR-0095 — Revisão controlada de gabarito e recorreção objetiva

- Status: implementado em candidato v0.13.5; aceite de produção pendente.
- Data: 2026-11-28.
- Contexto: V83 automatiza notas objetivas, mas o gabarito não pode ser alterado pelo editor genérico após uso. Quiz ao vivo e motor shadow compartilham a questão.

## Decisão
- Revisão por uma questão objetiva de atividade interna, com versão esperada, prévia SHA-256 vinculada ao impacto, justificativa e identidade docente. POST com CSRF; confirmação recalcula o plano sob locks e rejeita mudança concorrente.
- Lock de atividade antecede locks de entregas ordenados por ID; início de tentativa, edição estrutural e preparação de quiz usam o mesmo lock de atividade. Tentativas individuais em andamento bloqueiam a revisão; não há expiração forçada. Limite operacional de 2.000 tentativas por transação.
- Gabarito canônico vigente vale para novas tentativas e novas rodadas. V84 registra snapshot de chave de rodadas existentes por backfill exclusivo e novas rodadas ao preparar. Quiz e shadow usam o snapshot; XP/eventos históricos não são recalculados. Estrutura bloqueada também após uso em rodada. O snapshot representa a chave presente na migração, não reconstrói alterações históricas desconhecidas.
- Anulação individual reversível: crédito integral inclusive sem resposta, sem alterar peso ou chave para rodadas ao vivo. Em caso de resposta legada que se tornaria não determinística ao desfazer a anulação, bloquear reversão em vez de deixar nota automática inconsistente. Cópias de atividades começam sem anulação e sem histórico, com chave vigente.
- Atualizar somente critérios automáticos compatíveis já persistidos. Preservar notas manuais, rubricas próprias, entregas externas, complementares e legados sem critério; reportar quantidade preservada. A ação de recuperação V83 pode preparar entregas internas não finalizadas, sem modificar avaliações históricas incompatíveis. A prévia mostra aumento, diminuição, notas publicadas e preservadas.
- Uma transação altera a chave, incrementa a revisão, grava nota anterior e nova por entrega alterada, razão, autor, timestamp e impacto. Publicação prévia permanece; devolutiva textual não é reescrita e o aluno vê data de revisão da nota publicada. Não publica nota privada nem sincroniza externos.
- Estatísticas descrevem todas as tentativas internas entregues conforme a chave vigente, não a nota de rubrica personalizada. Sem gabarito nos endpoints de participante.
- Mudança de peso permanece bloqueada, pois exige política de denominador, rubrica, XP e histórico; não incluída no escopo de I7 (anulação).
- Rollback operacional: V84 adiciona colunas e tabelas, mas o binário V83 não entende revisão/snapshot/anulação após uso da funcionalidade. Após a primeira revisão, usar roll-forward ou estratégia de recuperação validada específica; não executar rollback cego nem restaurar backup antigo perdendo entregas. Antes da publicação validar V83→V84 com backup representativo, restore V84 populado, e recuperação de aplicação compatível. Gates de CI/aceite não foram dispensados.
