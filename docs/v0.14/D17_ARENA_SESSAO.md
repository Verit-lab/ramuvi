# D17 — Arena e Sessão: vocabulário de produto

- Data: 2026-12-02
- Estado: decisão de produto aprovada; implementação submetida à revisão.
- Substitui D10 e resolve Q11 no contexto da Arena.
- Notion: https://app.notion.com/p/429f3eb198c3816187d8c1af5ca7ff12
- Baseline: PR #205 (9a7f8fe).

## Contrato semântico

| Contexto | Texto |
| --- | --- |
| Módulo, navegação Teach e Learn | Arena |
| Instância da interação | Sessão |
| Ação que abre o módulo sem iniciar | Abrir Arena |
| Ação que efetivamente cria uma sessão | Iniciar sessão |
| Sessão ativa | Em andamento |
| Retomada pelo professor | Retomar sessão |
| Ingresso do estudante | Participar da sessão |
| Sessão encerrada | Encerrada |
| Histórico | Histórico de sessões |
| Atualização imediata de dados/resultados | Em tempo real |

"Aula" é preservada para o conceito pedagógico e para títulos definidos pelo professor. Títulos de sessões existentes não são migrados. Não substituir termos por texto competitivo. A Arena inclui atividades, materiais, dinâmicas colaborativas e avaliações.

## Implementação

Revisão de textos no frontend, metadados, ingresso, Teach, Learn, Home (hub e fallback), projeção, dinâmicas, landing, textos legais sem alteração de sentido, rótulos acessíveis e testes. As fases de apresentação de interaction-lifecycle são textos de UI, não estados de API. A distinção entre abrir o módulo e iniciar uma sessão é preservada. Rotas /learn/live e /join, IDs, flags, backend, banco, contratos HTTP/WS e permissões inalterados.

## Validação e limites

Executar testes unitários, typecheck, lint e diff check. E2E e homologação visual no gate da v0.14. Revisar protótipos Figma e textos retornados pelo backend em suas fatias; nenhum deploy ou merge automático. Não introduzir estados ou funcionalidades inexistentes.

Evidência local: 707/707 testes unitários, typecheck, lint (0 erros, 91 avisos) e diff check aprovados em 2026-12-02. E2E não executado neste ambiente.
