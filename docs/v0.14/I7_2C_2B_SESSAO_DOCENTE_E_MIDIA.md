# I7.2c.2b — Fatia 03: sessão docente e revalidação de mídia

05/12/2026. Base ccc9c19f. Implementação direta, sem Claude nesta fatia. Sem novas dependências, API pública, migração, flags ou infraestrutura.

## Achado e correção

O principal ROLE_TEACHER capturado no handshake WebSocket sobrevivia ao logout HTTP. O canal docente contém informações privadas. A autorização não pode depender apenas do principal capturado.

TeacherSocketSessionInterceptor vincula o canal docente ao ID de HttpSession e nome autenticado no handshake, consultando SessionRepository (Spring Session JDBC) em cada verificação. Sessão ausente/expirada, contexto ilegível ou sem papel docente/nome correspondente e indisponibilidade do repositório falham fechadas. Não salva nem renova o prazo de inatividade HTTP. No modo emergencial documentado sem JDBC, usa sessão nativa e checa ID/contexto, com tratamento de invalidação; modo emergencial não homologado nesta fatia. O identificador permanece no servidor, sem payload/log de credencial. Não vincula canal público do projetor à sessão docente.

Handler exige o verificador antes de registrar docente e antes de processar frames docentes. Gateway revalida cada envio regular ao docente, incluindo sinal terminal; após invalidação, fecha 1008 sem enviar payload. Um logout não invalida outra sessão HTTP do mesmo usuário. A garantia é na fronteira de verificação, não cancelamento de bytes já enviados ou fila previamente autorizada. Não é revogação instantânea de socket ocioso sem tráfego. Há custo de consulta JDBC por frame; medição sustentada pendente. Não altera o modelo de professor global: SEC-06 continua bloqueado até decisão sobre isolamento institucional.

## Evidências

- I7.2b: quatro cenários anteriormente pendentes reexecutados e aprovados. LEARN01 indisponibilidade de credenciais com API mock (Chromium/WebKit); edição de Jornada publicada (Chromium/WebKit) com backend e PG17 reais, dados sintéticos, build local da rodada ccc9c19f. Primeira execução da Jornada falhou por backend não iniciado (ECONNREFUSED); reexecução isolada 2/2, sem alteração de teste. Logs /tmp/ramuvi-i72-pending-e2e.log e /tmp/ramuvi-i72-journey-real.log. Oito skips anteriores ainda precisam classificação.
- Segurança: 19 unitários + 34 IT PostgreSQL (ContentMediaIT 9, LibraryShareHttpIT 13, SessionTeamsHttpIT 6, SecurityAndMigrationIT 6). BUILD SUCCESS, sem erros/falhas/skips na rodada final. Novo teste usa dois logins HTTP e sockets reais, logout do primeiro, HTTP 401, broadcast docente não entregue ao revogado, fechamento 1008 e segundo continua com evento e PONG. Na primeira rodada o teste não autenticava WS porque login usava localhost e WS 127.0.0.1; fixture alinhada a localhost, sem enfraquecer asserções. Logs /tmp/ramuvi-i72-teacher-security.log e /tmp/ramuvi-i72-teacher-security-r2.log.
- Mídia/compartilhamento: testes existentes confirmam CSRF e papel docente, uploads/sanitização SVG/headers, mídia de publicação ativa e retirada, proprietário de item pessoal, links revogados/expirados e anonimização. Não constitui auditoria exaustiva de importações HTML/Mermaid ou de todos os adaptadores.
- Carga funcional de equipes 15/30/60: p95 privado 25/19/48 ms, fluxo 186/80/209 ms, frames 32/62/122; sem docentes conectados no teste de carga, não mede novo custo JDBC de canais docentes. Não SLA ou certificação de capacidade.
- Contrato V92 e git diff --check. 57 casos distintos direcionados nesta rodada (19+34+4), sem contar reexecuções.

## Sequência e limites

SEC-02/03/04 avançados; SEC-05 evidência parcial; SEC-01/06/07/08/09/10 ainda requerem fechamento. Não afirmar que expiração, rotacionamento de ID, fallback nativo, revogação de papel e reconexão pós-logout foram todos testados no navegador/ambiente real; teste real cobre logout e isolamento da outra sessão. I7.2b quatro E2E pendentes resolvidos, mas baseline integral e classificação de skips pertencem ao gate I7.3. I7.2d, I7.2c.3 e I7.2e continuam abertos. Sem age/custódia/offsite, sem recuperação real nem autorização para produção. Próxima fatia: matriz de autorizações e auditoria de conteúdo/transportes, corrigindo somente defeitos comprovados. NO-GO preservado.
