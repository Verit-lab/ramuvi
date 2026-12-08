# I7.2c.2b — Fatia 02: revogação e projeção

Base 885b2223, execução supervisionada I7.2. Sem alteração de payload regular, schema V92, flags, infra ou dependências.

- markConnected mantém lock compartilhado da sessão e usa a autorização transacional de interação para proteger matrícula, aluno, identidade/conta e token até o commit. Conflito NOWAIT devolve 409 internamente. AUTH_PARTICIPANT nesse conflito encerra socket com 1013 (reconectar com a mesma credencial), sem AUTH_FAILED/1008 que induziria recuperação/rotação. Não se registra socket se persistência falhar.
- ProjectorCredentialCurrent verifica código vigente, sessão ativa, turma ativa, validade temporal. Socket autenticado usa verificador no envio regular (inclusive PONG), falha fechada. Código antigo não autoriza frames regulares após rotação; mantém sinal terminal mínimo, sem payload docente. Não garante cancelamento de frames já enviados/enfileirados no instante da revogação. Pode haver desconexão antes do sinal final devido a outros broadcasts afterCommit; reconexão precisa ser validada no navegador. HTTP continua usando contrato de lookup; não é auditoria integral de mídia.
- Mensagens do handler não propagam exceções inesperadas de autenticação/SQL; 4xx de domínio preserva razão, erro interno genérico. Logs de outras camadas ainda precisam revisão de PII.
- Limites: modelo docente é uma credencial global (SecurityConfig/InMemoryUserDetailsManager); ROLE_TEACHER tem todo o domínio administrativo. Não há isolamento por professor/organização. Revogação da sessão HTTP de um docente já conectado, auditoria integral de conteúdo/arquivos, rate limits/CSRF/CORS/CSP e inventário SEC-01 ainda abertos. Não adotar multi-tenancy implicitamente.

## Validação

Rodada final: 22/22 unitários + 27/27 integrações PostgreSQL (SessionTeamsHttpIT 5, LinkedStudentDeclaredJoinIT 8, DeviceClaimIT 4, RealtimeConcurrencyIT 10). Sem falhas/erros/skips. Inclui conflito de matrícula durante markConnected, código válido/estrangeiro/rotacionado/encerrado, descarte de frames a projetor revogado, sinal terminal mínimo, 1013 sem AUTH_FAILED. Primeira rodada 21+27 é subconjunto. Logs /tmp/ramuvi-i72-supervised-security-final.log. Testes unitários/IT direcionados, não suíte integral.

## I7.2e — evidência parcial de desempenho

SessionTeamsHttpIT real, PostgreSQL 17 e WS loopback, candidato com novas verificações. Rodada final:

| Participantes | XP batch ms | Own team refresh p95 ms | max ms | fluxo ms | frames |
|---:|---:|---:|---:|---:|---:|
| 15 | 106 | 37 | 37 | 150 | 32 |
| 30 | 87 | 25 | 28 | 116 | 62 |
| 60 | 79 | 47 | 51 | 132 | 122 |

Valida integridade e privacidade do placar, não sustentação de 30 minutos, duas sessões simultâneas, dinâmica de respostas ou quatro horas. Sem CPU/heap/DB pool ou latência WAN. Sem SLA, regressão comparável A/B controlada ou certificação de capacidade. I7.2e aberto.
