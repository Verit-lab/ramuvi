# Refinamento Teach — Jornadas e Atividades
Data: 2026-12-04 | Base: fix/preview-teach-ui-refresh (b460365d)
Decisão: propostas B aprovadas (menu de importação e métricas agrupadas).

## Plano e critérios
1. Remover a soma de gap e padding no workspace, mantendo 20–24 px no mobile e 24–32 px em desktop.
2. Retirar cabeçalhos redundantes; manter título semântico e turma ativa visível.
3. Reusar Menu/MenuItem para importar arquivo e colar JSON; cópia de outra turma mantém fluxo próprio. Nova atividade é ação primária.
4. Agrupar os três indicadores numa superfície sem alterar cálculo; preservar nomes acessíveis.
5. Reusar StatusFilter (mesmo padrão de Alunos/Turmas), inclusive tipo de atividade. Busca flexível, nome acessível e estados reais. Manter contagem e limpeza.
6. Retirar superfície externa do catálogo de jornadas; preservar seleção, edição, estados vazio/erro/carregamento.
7. Validar typecheck, testes unitários e E2E responsivos, teclado, tema e regressões de importação.
Sem mudanças de API, banco ou dependências. Não criar componentes genéricos especulativos. Não alterar publicação, regras de jornada ou cálculo de XP.

## Implementação e validação
- Cabeçalho compacto nas duas telas, turma identificada, h1 acessível. Mesmo StatusFilter já usado em Alunos/Turmas (seleção imediata, foco, Escape e indicação ativa), inclusive para tipo de atividade. Menu compartilhado aprimorado para focar o primeiro item na abertura por Enter/Space.
- Sete símbolos novos exportados; catálogo canônico de 35 SVGs e teste de paridade atualizado. Ações com alvo de 44 px, métricas em uma superfície e listagem sem card externo redundante.
- TypeScript e 734/734 testes unitários aprovados. Lint escopado inicial sem erros; warnings de efeitos em código existente e um introduzido posteriormente removido. Teste novo: 2/2 Chromium/WebKit com mocks, temas claro/escuro, larguras 320, 390, 768, 1024 e 1440 px, teclado, foco, filtros, hit-testing e modais. Desalinhamento observado a 320 px corrigido; tolerância de arredondamento subpixel aplicada ao teste de alvos de toque.
- Regressão da suíte teach-mobile-top-nav: 25/26 na primeira execução (13/13 Chromium, 12/13 WebKit). Um cenário Home/Integrações em WebKit registrou erro de access control ao navegar; reexecução isolada 1/1 aprovada. Não classificar como execução integral verde nem como causa definitivamente identificada. Sem relaxamento do guard de erros.
- Testes E2E com API real adaptados aos novos controles, não executados neste ciclo; aceite em iPhone físico, build de produção/CI integral e promoção remota permanecem pendentes. Acesso SSH da homologação indisponível neste ciclo. Preservar produção, backend, banco e migrações; não promover a main. Rollback de código: b460365d.

## Revalidação do candidato e estabilidade do teste
- Aguardado o estado resolvido da consulta de integração antes de cada transição de navegação no cenário E2E Home/Integrações. Hipótese: navegação prematura interrompia a consulta; não é confirmação de defeito no código de produção. Guard de erros preservado.
- TypeScript e 734/734 testes unitários aprovados novamente. Build Docker de produção do código eaba13e7 aprovado com flag exclusiva da homologação, imagem linux/amd64, usuário arena e identidade HTTP 0.14.0+eaba13e77de6 confirmados.
- Contra o container local do build de produção: Home/Integrações WebKit 3/3 consecutivos; suíte completa teach-mobile-top-nav 26/26 (13 Chromium, 13 WebKit), com mocks. Não equivale à CI integral ou a testes com API real.
- A imagem local ramuvi-preview-frontend:eaba13e7 está pronta para avaliação. A alteração subsequente é exclusiva de teste e documentação. Deploy remoto e aceite físico continuam pendentes; nenhuma alteração na VPS neste ciclo.
