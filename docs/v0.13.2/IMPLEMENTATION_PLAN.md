# v0.13.2 — Content Explorer UX Refinement

Base 0.13.1 / V76. A numeração 0.13.2 preserva SemVer; Interactive Learning fica no próximo incremento. Escopo autorizado: cabeçalho contextual, ações sob demanda, canvas e leitor integrado, preferências, responsividade/acessibilidade, correções de backup. Não há mudança de domínio, API, schema ou snapshots.

- Reutilizar os componentes da Biblioteca e os ícones/menus do DS; retirar títulos e controles redundantes.
- Canvas local com transformação, enquadramento inicial e zoom em torno do cursor; preservar a posição manual e o leitor canônico.
- Separar preferências persistentes (modo, proporção) do estado do material aberto. Nenhum backend novo.
- Manter projeção por outline e âncoras, não alterar Markdown histórico.
- Corrigir readiness e manifesto vazio; validar cadeia de release e testes de regressão.
- Publicar somente após CI exata, backup pareado, smoke e autorização A4; não declarar aceite físico inexistente.

Rollback: imagens 0.13.1, mesmo schema V76; preservar volume e dados, não restaurar banco antigo sobre produção.
