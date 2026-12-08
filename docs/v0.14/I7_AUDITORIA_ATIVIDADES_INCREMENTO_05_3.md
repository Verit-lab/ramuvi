# Auditoria transversal — I05.3 Atividades

06/12/2026. Base `1b51c259`. Escopo: autoria Teach, roteiro, disponibilidade e acompanhamento de entregas. Sem migrações, dependências, alterações de API ou lógica de avaliação no servidor.

## Achados e decisões

- Roteiro: separar falha de leitura de vazio confirmado; bloquear edição e gravação sem leitura válida; retry explícito; descartar rascunho ao confirmar saída e recarregar antes de editar. Não fazer PUT ao abrir atividade inalterada; explicitar salvamento prévio quando alterada.
- Questões: incluir JSON não importado no estado pendente; permitir limpar rascunho manual/JSON; bloquear revisão e persistência até concluir ou limpar; validar manual com o contrato comum do pacote; XP inteiro 0..2147483647 (Java int), URL externa HTTP(S). Rótulos de alternativas corretas e remoção contextualizados; mensagens docentes sem detalhes de persistência desnecessários.
- Salvamento: atividade anteriormente identificada mas ausente do catálogo não deve virar criação nova; sincronizar editor com retorno do servidor; bloquear controles do editor durante escritas e disponibilidade. Não alterar feature flag nem operações explícitas de publicação/retirada.
- Entregas: consulta falha não equivale a zero alunos; invalidar dados e seleção na atualização; desabilitar correção baseada em leitura não confirmada. Filtros como botões pressionáveis, metadados e ação visíveis em largura compacta; preservar feedback da preparação em lote após refresh. Nenhuma nota/feedback publicada pela preparação de IA.

## Evidência

- 763/763 testes unitários, TypeScript, ESLint, formatação do gate e build aprovados.
- Rodada final única: 10/10 cenários E2E (5 Chromium e 5 WebKit mobile). Regressões de catálogo, estado vazio e publicação versionada; novos cenários de questão/JSON pendente, erro/recuperação do roteiro, descarte confirmado ou cancelado, ausência de PUT indevido, XP fracionário rejeitado, erro inicial e atualização de entregas, seleção invalidada, feedback do lote persistente, geometria de 320 a 3440px nos temas claro/escuro. Testes com APIs simuladas. A primeira rodada detectou dois problemas nas fixtures (seleção por label preenchido e rota de integração ausente); corrigidos sem reduzir as asserções. Seleção WebKit na CI ampliada.
- Limites: não foi realizada integração com PostgreSQL real, execução real da IA, auditoria integral de rubricas, importadores externos, edição individual de questões já cadastradas ou navegação global protegida contra saída. Firefox, leitores de tela, dispositivos físicos e aceite visual autenticado pendentes. CI e publicação integral seguem gates próprios. Próximo I05.4 Arena, sem redesign indiscriminado.
