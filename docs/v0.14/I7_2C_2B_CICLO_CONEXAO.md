# I7.2c.2b — Fatia 01: ciclo de conexão

05/12/2026. Base 056a488d. Execução do plano diretor I7, SEC-02/03 parcialmente atendidos. Sem expansão funcional, mudança de payload, schema, flags, dependências, GitHub ou VPS.

## Achados e correções

- A remoção do último socket e a persistência de connected=false podiam ocorrer depois da reconexão de outro socket do mesmo participante. Agora as transições de presença e o registro são serializados por (sessionId, participantId), usando 256 locks fixos locais ao handler; não criam mapa ilimitado. Locks têm colisões possíveis e são adequados apenas à arquitetura atual de uma instância.
- SessionRealtimeGateway altera registros de sessão/participante/professor/projetor por compute/computeIfPresent, evitando remover conjuntos que receberam sockets concomitantemente. Não é snapshot atômico global dos quatro registros.
- Autenticação valida token, confirma conexão no banco antes de registrar socket e não registra quando a escrita falha. Reautenticação com a mesma credencial não altera joinedAt se já conectado. A operação markConnected adquire lock compartilhado de sessão antes do participante, compatível com encerramento e entrada de membro. Mantém a validação da credencial corrente.
- Fechamento serializado no mesmo participante, remove atributos de identidade para não repetir a baixa no callback duplicado. Conta somente sockets abertos da mesma credencial; um socket de token antigo não mantém a presença da credencial substituta. Mensagens recebidas em socket fechado são ignoradas. Token revogado não pode dar baixa na credencial substituta.
- Envio de eventos e snapshots permanece fora dos locks de presença; notificações docentes são invalidações para reconsulta, não estado autoritativo. Eventos podem chegar em ordem diferente; não há promessa de ordenação global. A autorização de saída existente continua ativa.

## Evidências

Primeira rodada: 4/4 novos unitários passaram; 3 testes antigos falharam porque mocks de socket não declaravam isOpen=true. Corrigidas fixtures, preservadas as expectativas de autenticação, transporte e snapshot. Segunda rodada 20 unitários e 25 IT aprovados. Rodada final: 20/20 unitários (7 classes) + 26/26 IT PostgreSQL real (SessionTeamsHttpIT 5, LinkedStudentDeclaredJoinIT 8, DeviceClaimIT 4, RealtimeConcurrencyIT 9), BUILD SUCCESS, zero falhas, erros ou skips. Não somar reexecuções.

Novos unitários: reconexão enquanto baixa do último socket está pausada; duas conexões da mesma credencial e callback duplicado; token antigo não impede baixa do substituto; falha de persistência não registra socket. Usam gateway real e serviço de persistência simulado. Novo IT: segundo socket preserva joinedAt; reconexão após início da transação de encerramento é rejeitada, mantém connected=false e credencial inválida. IT de equipes, credenciais e interações reexecutados. Contrato V92 e diff check aprovados. Logs /tmp/ramuvi-i72c2b-lifecycle.log, /tmp/ramuvi-i72c2b-lifecycle-r2.log e /tmp/ramuvi-i72c2b-lifecycle-final.log.

## Limites e sequência

Não é fechamento de SEC-02/03 completo: ainda revisar revogação simultânea de matrícula/identidade durante o próprio markConnected, falhas entre commit e publicação de snapshot, consistência do cadastro de presença no encerramento, autorização de canais docente/projetor após revogação, leitura privada e demais adaptadores HTTP/WS, concorrência de reconsulta no Teach. Não comprova ordem global de entrega de frames, escalabilidade horizontal, desempenho sob carga sustentada ou dispositivos físicos. Não mudar para distribuição/múltiplas instâncias sem contrato de presença próprio. Nenhum teste novo de navegador; pendências I7.2b mantidas. Claude não foi acionado nesta fatia delimitada; revisão direta e testes independentes do runtime. Próxima fatia SEC-01/04/05/06 e demais itens do plano, antes do aceite integral. NO-GO estável.
