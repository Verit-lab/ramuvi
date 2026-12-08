# Auditoria transversal — I05.2 Jornadas

Base aee4f110. Escopo: editor Teach e seletor de materiais; sem mudança de API, banco, dependência ou lógica de progressão no servidor.

- Corrigir inserção de conteúdo em módulo intermediário: inserir após seu último item, manter sectionId/sectionTitle, e vincular recurso pela mesma associação de snapshot. Novo módulo usa UUID de agrupamento temporário aceito pelo contrato StageInput; ID persistido vem da resposta. Nomes de módulos novos não colidem e edição não remonta a cada tecla. Validar títulos vazios explicitamente.
- Separar alteração estrutural de liberação ainda não aplicada. Bloquear ações independentes que substituiriam o draft ou exportariam/publicariam uma versão diferente; mensagem de orientação; impedir alteração dos campos durante escrita. Proteger descarte de texto e Markdown, sem mudar confirmação destrutiva existente.
- Seletor de Biblioteca: limpar estado na abertura, geração de requisição, retry, vazio real e busca sem resultados. Preservar módulo de destino. Código de acesso: carregando, erro/retry e estado confirmado; não disponibilizar ação para arquivada.
- Interface: remover falsa alça de drag, indicar ordem local, eliminar numeração duplicada, alvos de 44px, scroll interno dos diálogos e tokens semânticos.

## Validação
- 762/762 unitários, TypeScript, ESLint e build passaram. Duas verificações estáticas iniciais exigiam o vínculo explícito `learningResourceId: resource.id`; mantido no ramo de inserção de recurso.
- 6/6 regressões existentes dos catálogos/Biblioteca nos dois motores, e 2/2 cenário novo I05.2 em Chromium/WebKit após ajustes na fixture (locator relativo e CSRF simulado). Cenário verifica ordem e IDs no PUT, confirmação do PATCH de liberação, bloqueio de ações com draft sujo, retry de código/Biblioteca, busca vazia, foco e geometria 320–3440 nos dois temas. API simulada; não equivale à integração com persistência real. Teste incluído na seleção WebKit CI.
- Pendente: integração real de Jornada publicada e snapshots, validação de importadores (Notion, arquivos, IA) e sobrescrita completa, acessibilidade física e leitor de tela, Firefox, CI integral. Não declarar resolvida a proteção de saída global. Preservar homologação e produção até gates. Próxima fatia I05.3 Atividades.
