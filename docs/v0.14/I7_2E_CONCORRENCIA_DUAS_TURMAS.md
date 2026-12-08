# I7.2e — Concorrência funcional de duas turmas

05/12/2026, base 44784d80. Amplia teste de carga do domínio equipes, sem alterar capacidade funcional, flags, dependências ou banco.

## Ensaio e achado

SessionTeamsHttpIT exercita 15/30/60 participantes com WebSocket docente autenticado e projetor, mais duas turmas de 60 em paralelo, sincronizadas por barreira após autenticação de todos. Identidades de equipes distintas em cada turma para detectar mistura de projeções. Verifica 120 participantes + 2 docentes + 2 projetores conectados, batch XP, atualização privada correta, ranking público sem PII, modo OFF/individual, ping docente e encerramento. Frames do gateway são globais; delta em paralelo não é atribuível a uma turma.

Primeira execução passou nas asserções (3 unitários + 7 IT), mas logs mostraram IllegalStateException em Tomcat getUserProperties durante decorate/send concorrente ao fechamento. Supervisor não aceitou apenas BUILD SUCCESS. Correção mínima: se socket fecha após isOpen e lançamento de IllegalStateException no envio, liberar estado do gateway e preservar broadcast dos demais. Se ainda aberto, propagar exceção inesperada; não suprimir falhas de programação. Teste reproduz fechamento do adaptador nativo durante decorate e comprova entrega a socket restante.

## Resultado final

16/16 unitários (GatewayResilience 8, ParticipantConnectionLifecycle 5, TeacherSocketAuthorization 3), 17/17 integrações PostgreSQL (SessionTeamsHttpIT 7, RealtimeConcurrencyIT 10). BUILD SUCCESS. Zero ocorrências de "Unhandled exception after connection closed" no log final. EOF esperado durante abort dos sockets de teste não representa falha de entrega. Logs /tmp/ramuvi-i7-concurrent-teams.log e /tmp/ramuvi-i7-concurrent-final.log.

| Perfil | batch ms | p50 ms | p95 ms | p99 ms | fluxo ms |
|---|---:|---:|---:|---:|---:|
| 15 | 23 | 5 | 14 | 14 | 37 |
| 30 | 35 | 9 | 11 | 12 | 47 |
| 60 | 59 | 15 | 17 | 20 | 80 |
| 60 + 60 / turma A | 239 | 53 | 61 | 61 | 303 |
| 60 + 60 / turma B | 238 | 54 | 60 | 62 | 304 |

Loopback, PostgreSQL 17, aplicação real, dados sintéticos. Esta é evidência funcional de pico e isolamento de domínio, não ensaio de 30 minutos/4h, SLA, capacidade certificada, carga de WAN, dinâmica de quiz simultâneo, medição de CPU/heap/GC/DB ou avaliação de saturação. Não inventar orçamento. SEC-06 (modelo docente global), recuperação cifrada, observabilidade, regressão e aceite continuam separados. Contrato V92 e NO-GO preservados.
