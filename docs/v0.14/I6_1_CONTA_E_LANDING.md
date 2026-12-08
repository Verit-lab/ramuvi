# I6.1 — Conta Learn e adequação da landing existente

04/12/2026. Base fed11c10. Decisão do responsável: redesign criativo da landing na v0.15; revisão visual adicional da Jornada pelo responsável após publicação autorizada na VPS. Não converter intenção de migração em autorização de promoção. A decisão está registrada em LOCAL_CONSOLIDATION.md.

## Entrega

- Conta: título sem repetição, escala de conteúdo já existente aplicada, agrupamentos planos em mobile <=600px e grid desktop preservado; retry explícito na falha de consulta de sessão. Não mudar preferências, formulários, critérios de ingresso ou identidade C4.3.
- Revalidar conta após resposta de turmas; ignorar requisições superadas por revisão local; remover estado anterior ao encerrar sessão ou detectar revogação/troca de conta. 401/403 em fetchStudentClassrooms distinguem indisponibilidade de sessão; 404 preserva contrato legado. Formulários de ingresso somente após consulta de turmas bem-sucedida. Essa defesa não é revogação instantânea de uma aba ociosa; o polling de pedidos de ingresso e outros consumidores de fetchStudentClassrooms não foram refatorados integralmente. Perfis de dispositivo continuam no bloco independente existente.
- Landing: apenas FAQ, adequando ranking para placar e evitando anunciar exposição de dados ou modos de placar como universais. Sem alteração estrutural, motion, comparador ou parallax. Não altera textos jurídicos.
- Sem API nova, migração, dependência, flags, GitHub ou VPS. Não revalidado Figma.

## Evidências

- 746/746 testes frontend, TypeScript, build de produção, contrato V92 e git diff --check aprovados. ESLint escopado: zero erros, um aviso react-hooks/set-state-in-effect no carregamento de turmas; manter como ponto de revisão, sem silenciar regra.
- Primeira rodada E2E (28 casos): 24 passaram, 4 falharam. Causa verificável: locator de alert ambíguo com anunciador Next e fixture axe sem rotas capabilities/classroom-links/requests (proxy tentou backend local desligado, 500). Corrigidos seletor e mocks específicos; guard do navegador preservado.
- Reexecução 12/12 casos focados Chromium/WebKit (inclui os quatro inicialmente reprovados). Total de 28 cenários distintos aprovados entre rodadas, não 36; os 16 não repetidos não foram reexecutados no SHA final. Testes com APIs simuladas. Axe-core sem achados no corpo das páginas de conta e entrada avaliadas nos dois temas. Landing sem overflow 320–1920 e fluxo GET preservado; conta testada em 320–1920, inclusive duas colunas desktop e ausência de contorno lateral mobile. Dois novos cenários validam retry e mudança de identidade durante a consulta.
- Não executada regressão backend/integrada real nesta fatia de frontend. CI integral, provedor OIDC real, segurança transversal, dispositivo físico e aceite operacional permanecem pendentes.

Próxima fatia I6.2: configurações Teach, mensagens/estados e tokens restantes, preservando seções aprovadas. I7: auditoria e consolidação integral antes de GitHub, release e VPS. Revisão de Jornada após publicação não autoriza novos escopos antecipadamente.
