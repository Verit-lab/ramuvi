# I05.6 — Plano técnico: superfícies transversais

06/12/2026. Base 050bc93a. Última fatia de refinamento antes da estabilidade e governança. Preservar identidade C4.3, navegação, contratos de domínio e componentes especializados. Sem novas dependências, backend, esquema ou deploy.

## Diagnóstico e aceite

1. P1 — `useModalKeyboard` não recupera foco perdido por controles desabilitados, não distingue camada ativa e não inerte o fundo. Consolidar ciclo de teclado, isolamento do fundo e restauração em modais compartilhados; migrar drawer da Arena, overlay do Timer e reautenticação. Escape apenas da camada superior, respeitando menus, diálogos nativos e composição IME. Reautenticação não pode ser dispensada por Escape. Preservar guardas de escrita e descarte, locks existentes e runner especializado.
2. P1 — menus compartilhados interceptam Escape global e desmontam antes de Tab navegar, com perda de foco; `StatusFilter` também precisa saída consistente. Roving por setas, itens fora do Tab sequencial, Escape local, Tab retorna ao fluxo a partir do trigger e focusout fecha. Manter ação sem alterar seu contrato.
3. P2 — confirmação informativa e erro global sobrepõem controles; texto não interativo não deve capturar ponteiro. Preservar dismiss explícito de erro e anúncios. Usar tokens, quebra de texto e viewport seguro. Não mudar política de substituição de mensagens sem inventário.
4. P2 — `Field` substitui ID e descrições preexistentes; compor metadados acessíveis em vez de apagar. Preferência de sessão deve proteger contra dupla escrita e manter estado não confirmado até retry GET. Não mudar opções nem duração de sessão Arena.

Gates: teste comportamental de Tab/Escape/foco perdido, foco de retorno, menu, Timer aninhado e login quando viável; regressões de Teach/Arena/Biblioteca/Jornadas, configuração e Learn runner; unitários, TypeScript, lint, formatação, build. APIs simuladas, Chromium/WebKit. Não declarar WCAG integral, dispositivos físicos, toda superfície modal ou segurança de servidor validada. Reversão por revert. Próxima fase I06 estabilidade/governança, depois I07 release condicionada aos gates.

## Resultado da implementação

- `useModalKeyboard`: pilha de camadas, prioridade de reautenticação, ownership de inert, isolamento de irmãos adicionados após a abertura, foco inicial/recuperação, Tab e Escape apenas da camada ativa, respeito a diálogos nativos/menus/IME, retorno de foco quando o controle existe. Drawer da Arena, overlay Timer e login expirado adotam a base. Locks corporais permanecem contados. Componentes especializados e diálogos nativos não foram migrados indiscriminadamente.
- `Menu`/`StatusFilter`: controles fora da ordem sequencial de Tab, saída de volta ao fluxo do trigger, Escape local, navegação por setas preservada, fechamento por foco externo, filtro não reabre quando volta a habilitar. Toast usa tokens semânticos e área de texto não interativa; dismiss não participa do fundo inerte; live regions persistentes. Field preserva ID e compõe descrições/invalid existentes.
- `LibrarySharePanel`: trava de escrita síncrona e proteção de fechamento durante geração/revogação; preserva token de uso único retornado e link quando QR falha. `TeacherLogin` e `TeacherSessionSettings`: guardas de comandos repetidos; reautenticação preserva rascunho e não dispensa a autenticação. Preferência de sessão mantém GET explícito após falha ambígua.

## Evidência e limites

- 764/764 unitários; TypeScript, ESLint, build e formatação aprovados. A rodada inicial detectou tipo incorreto do evento IME do React e teste estático do drawer que pressupunha implementação local; corrigidos sem retirar as verificações de Escape, Tab, foco e isolamento. Teste estático agora verifica o contrato no hook compartilhado.
- Rodada principal única: 20/20 E2E (10 Chromium + 10 WebKit mobile), regressões de MOB07/MOB14, catálogos, Biblioteca, Jornadas, Arena e casos novos de reautenticação com rascunho, Tab, inert e Timer aninhado. Rodada complementar: 4/6 aprovados (configuração e runner); fixture de compartilhamento omitiu tags obrigatório, corrigida e 2/2 reexecutados. Total 26 casos distintos aprovados em rodadas separadas; não declarar rodada única de 26. APIs simuladas. Seleção WebKit CI ampliada.
- Limites: não foi feita migração integral dos diálogos especializados, auditoria de todos os formulários/estilos, teste de leitores de tela físicos, avaliação assistiva integral de live regions, Firefox, iOS/Android físicos, integração real da autenticação, compartilhamento e preferências ou aceite visual Figma. Não alterar backend, flags, dependências, banco ou deploy. Próxima fase I06 estabilidade e governança; release NO-GO enquanto gates pendentes.
