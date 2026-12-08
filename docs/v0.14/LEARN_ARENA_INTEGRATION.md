# LEARN01–07 — unificação da experiência do aluno

Base f098d14. Plano aprovado após capturas de Learn com erro genérico e Arena independente. O código confirmava redirecionamento de MemberLiveClasses para /join e tratamento genérico do catálogo. Logs agregados da VPS continham 401/403 em /api/student-account/session e 200 em /api/student-account/study/journeys; sem correlação com a captura específica, causa de identidade não confirmada. Não alterar dados nem flags.

| ID | Entrega | Estado |
| --- | --- | --- |
| LEARN01 | Diferenciar indisponibilidade, autorização e vazio; retry e verificação da conta; falha total dos vínculos de dispositivo não vira catálogo vazio | Implementado, diagnóstico real parcial |
| LEARN02 | Handoff de membro em memória, vinculado a estudante/sessão; nenhuma leitura/escrita de token de convidado nesse caminho | Implementado |
| LEARN03 | Rota /learn/live/[sessionId], compartilhamento do runtime e retorno ao Learn | Implementado |
| LEARN04 | /join e ingresso legado preservados | Validado em simulação |
| LEARN05 | Modo foco responsivo, reversível, sem reabrir socket | Implementado |
| LEARN06 | Uma navegação Learn, sem marca ou landmark principal duplicados no runtime de membro | Implementado |
| LEARN07 | Testes de identidade, sessão, retomada e permissão | Parcial; OIDC real e aceite físico pendentes |

Evidências: 722/722 unitários, TypeScript, build; lint escopado sem erros (9 avisos de hooks/efeitos, incluindo dependência do ramo de membro no efeito existente). 26/26 E2E direcionados Chromium/WebKit; rodada complementar 8/8 com cenários sobrepostos (não somar como 34 casos únicos), cobrindo catálogo de dispositivo, ingresso de membro, 403 em rota direta, modo foco 320–1920px, ingresso público, materiais, revogação e reconexão com APIs/WebSocket simulados. CI ampliada para LEARN01/03 no WebKit. CI anterior f098d14: 2/4, suites E2E reprovadas. Nenhuma alteração backend, schema, regra pedagógica, concessão retroativa ou configuração de segurança. Figma/Notion não reconsultados. A próxima validação deve usar conta de aluno real, matrícula ativa, Jornada publicada e sessão liberada; verificar 401/403 na origem sem fallback. ADR-0100 complementa ADR-0076. Não declarar release estável.
