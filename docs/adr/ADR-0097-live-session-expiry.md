# ADR-0097 — Limite absoluto da sessão ao vivo

- Status: Proposto para a candidata da v0.13.4; implementação do limite de quatro horas autorizada pelo responsável do produto, aceite de release/implantação pendente.
- Data: 2026-11-30.
- Origem: relato de sessões esquecidas por mais de 48h e solicitação de encerramento automático em até quatro horas, reiterada na aprovação da implementação visual do Ao Vivo.
- Substituição restrita: ADR-0076 D1/D3, exclusivamente quanto à proibição de encerrar por idade. Preservar todas as demais fronteiras, segurança e regras de histórico.

## Decisão

Uma sessão ao vivo tem duração máxima planejada de quatro horas a partir de startedAt, independente de conexão, navegador, presença, token HTTP ou horário de último uso. Informar o limite antes da abertura e na interface docente. O encerramento automático usa o mesmo caminho transacional do encerramento manual, com ator SYSTEM, revogação de acesso temporário e notificações após commit; nunca altera a turma, as Jornadas, o progresso ou as notas persistidas. O professor pode encerrar antes.

O sweep verifica sessões vencidas a cada 15s, em lotes de até 100; a decisão é revalidada sob lock da sessão, idempotente. O tempo real de encerramento pode exceder o prazo durante indisponibilidade ou backlog; não é um deadline rígido de autorização de todas as requisições. Na primeira execução após ativação, sessões antigas já vencidas serão encerradas. Antes do deploy, inventariar as sessões ativas, comunicar o limite e obter aceite operacional específico. Dados reais não foram modificados.

## Alternativas

- Apenas alertar: mantém o problema observado pelo professor; não atende à solicitação.
- Temporizador no cliente ou autenticação HTTP: depende do navegador e não encerra os mecanismos do servidor.
- Fechamento por inatividade/desconexão: poderia interromper aulas legítimas; permanece proibido.
- Job distribuído ou nova tabela de configuração: complexidade desnecessária para o limite fixo vigente; reconsiderar somente com requisito comprovado.

## Compatibilidade e gates

Sem alteração de schema (V83) e sem mudanças de OIDC. O gate histórico conserva a proibição para versões anteriores; para o sucessor registrado 0.13.4 aceita exclusivamente LiveSessionExpirySweep, com política de 4h e ator SYSTEM. Não desabilita a cadeia de contratos nem concede exceção a outros schedulers ou versões. Herdeiros futuros devem registrar expressamente a continuidade da política. O verificador estrutural não substitui os testes Java de fronteira temporal, limpeza, idempotência e sweep.

Rollback de código não reabre sessões já encerradas. Aceite exige teste local/CI no candidato, revisão de impacto sobre sessões existentes e autorização de produção. Nenhuma ativação na VPS nesta rodada.
