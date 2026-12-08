# Ramuvi — Design System

## Objetivo

O Design System é a fonte única para decisões visuais e de interação da Ramuvi (Learn, Teach, landing pública e projetor).

Princípios:

1. clareza operacional antes de decoração;
2. informação primária domina informação secundária;
3. interação não depende somente de cor;
4. professor usa principalmente desktop, alunos principalmente mobile;
5. backend continua autoritativo; a UI apenas representa seu estado;
6. acessibilidade faz parte da Definition of Done.

## v0.14 · Fundamentos C4.3

A identidade C4.3 (aceita em 01/12/2026) é a base visual a partir da v0.14. Detalhes, decisões de 02/12 e evidências em [`docs/v0.14/I1_FUNDAMENTOS_C43.md`](v0.14/I1_FUNDAMENTOS_C43.md).

- Paleta: carbono `#171a1c`, marfim `#f5f4ef`, petróleo `#075f60` (acento, claro) / `#3cc7bf` (escuro), ouro `#e8b354` reservado à marca (`--ds-marco*`). O ouro nunca substitui a cor da ação primária.
- Tipografia: Bricolage Grotesque (`--font-family-display`, títulos), Inter (texto), JetBrains Mono (código). Escala `--type-caption` a `--type-h1`.
- Estados: `--ds-success`, `--ds-warning`, `--ds-danger`, `--ds-info` e `--ds-live` (ao vivo), cada um com `-surface`. Cor nunca é o único indicador de estado.
- Foco: `--ds-focus`, distinto do acento.
- Projetor: tokens `--projector-*`, escuro por padrão, variante clara por `data-projector-theme="light"`, independente do tema pessoal.
- Tema: Sistema por padrão, fallback claro.
- Marca: SVG é o formato mestre. Reutilizar `components/brand/RamuviMark.tsx` (Marco, geometria de redução) e `components/brand/RamuviLockup.tsx` (assinaturas Ramuvi, Teach e Learn); não substituir por letras, fontes de catálogo, emoji ou PNG em superfícies HTML. Preservar proporções, viewBox, antialiasing padrão, contraste nos temas e nome acessível. Usar assinatura integral quando houver espaço; em áreas compactas, usar o símbolo oficial e preservar o contexto acessível. PNG somente para compatibilidade (Apple Touch, PWA maskable, fallback) ou exportações que exijam raster, sempre derivado do vetor. Não fixar um mínimo de largura sem validação visual e responsiva.

## Composição mobile e conteúdo operacional (v0.14)

- Margem útil de 16 px, respeitando a área segura do dispositivo. Um único shell é responsável por cada inset; não somar novamente em filhos.
- Navegação global Teach até 768 px: marca e perfil na primeira linha; Turmas e Biblioteca na segunda, com rótulo visível, ícone e indicador ativo. Uma única árvore de navegação, sem barra fixa adicional.
- Desktop Teach: marca e destinos globais à esquerda; seletor da turma atual à direita, com símbolo temático e separação da conta. Popover não deve ser recortado; nome longo pode ser truncado apenas no seletor, nunca no título da Home.
- Home da turma: símbolo decorativo ampliado na região direita, sem moldura, com 7% de opacidade e cor temática; 88–112px no desktop e 72px no mobile. Camada atrás do conteúdo, sem eventos de ponteiro, com dimensões contidas na seção. Seletor e cards de turma mantêm seus símbolos próprios.
- Card de turma: símbolo ao lado do nome, inclusive em contêiner estreito; nome sem truncamento. Estado ativo implícito, inatividade explícita e sessão preservada no rodapé; ação única para abrir a turma. Contagem de resultados visível durante busca textual e anunciada por tecnologia assistiva.
- Navegação contextual Teach com cinco destinos superiores em fluxo, sem sobrepor conteúdo. Arena: header compacto de 52–56 px de referência, controles >=44 px, sem moldura redundante.
- Identidade, próxima ação e operações de apoio são seções irmãs. Card representa uma unidade funcional; não usar card para delimitar toda a página nem empilhar bordas decorativas.
- Usar títulos responsivos, espaços de 4/8 px e intervalos de 16–24 px entre seções, reconciliando tokens e largura real. Não reduzir fonte para forçar uma linha; campos nativos mantêm 16 px.
- Eyebrow contextualiza; título identifica; descrição explica algo não evidente; CTA comunica ação. Estado vazio recebe orientação; fluxos recorrentes não repetem instruções. Estado live usa texto e cor localizada, não fundo de alerta integral.
- Landing: header “Sou aluno / Sou professor”; CTAs “Entrar como aluno / Entrar como professor”; ingresso por código preserva GET /join. Marca integral quando couber, símbolo oficial em largura estreita.
- Métricas da visão de turmas têm ordem vertical estável; filtros e ordenação mantêm seleção acessível. Em largura extrema, permitir reflow sem ocultar funcionalidade.
- Evidências de revisão vinculadas ao SHA, breakpoint, tema e cenário. Automação não substitui homologação física.

## Tipografia

| Papel | Token | Referência |
|---|---|---:|
| Metadado mínimo / apoio compacto | `--font-size-2xs` | 12px |
| Label compacto / status | `--font-size-xs` | 13px |
| Label / breadcrumb / botão | `--font-size-sm` | 15px |
| Corpo / campo | `--font-size-md` | 16px |
| Título menor | `--font-size-lg` | 18px |
| Título de card/seção | `--font-size-xl` | 20px |
| Seção principal | `--font-size-2xl` | 24px |
| Título de página | `--font-size-3xl` (= `--type-h1`) | 32px |

Evitar `7px`, `8px` e `9px` para informação funcional.

### Papéis tipográficos (v0.11 / 11.7)

Cabeçalhos usam um **papel**, nunca um tamanho próprio. Mudar o valor do papel em `styles/tokens.css` ajusta todas as telas que o usam.

| Papel | Token | Valor | Onde |
|---|---|---|---|
| Título de página | `--font-size-page-title` | `--font-size-3xl` | Turmas, Início da turma, Biblioteca, Gerenciar turma, Configurações, Integrações |
| Título de seção | `--font-size-section-title` | `--font-size-2xl` | Abas da turma (Alunos, Atividades, Jornadas) |
| Título de dinâmica | `--font-size-dynamic-title` | `clamp(1.5rem, 1.8vw, 2rem)` | `DynamicHeader` da Arena (todas as dinâmicas) |
| Título de painel | `--font-size-panel-title` | `--font-size-xl` | Roteiro ao vivo, gaveta de ferramentas |
| Eyebrow | `--font-size-eyebrow` | `--font-size-2xs` (12px) | Rótulo acima de títulos, com `--tracking-eyebrow` |
| Descrição de página | `--font-size-page-description` | `--font-size-sm` | Parágrafo sob o título de página |

Espaçamento do título: `--page-title-margin`. Tracking de títulos: `--tracking-title`.

**Dívida registrada para a v0.12:** cerca de 1.170 declarações de `font-size` e 670 cores ainda são literais, e 585 tamanhos ficam abaixo de 12px em 33 arquivos. Na v0.11 foram corrigidos apenas os cabeçalhos e os painéis usados ao vivo (Presença e acesso, Roteiro). A migração é gradual, com regressão visual, e não faz parte da v0.11.

### Controles de página

Campos, seletores e botões de barras de ferramenta usam `--control-height` (44px), `--control-radius`, `--control-font` (16px, evita zoom no iOS) e, nos botões, `--button-font`/`--button-weight`. Cabeçalhos de página usam `--page-title-margin` e `--page-section-gap`; larguras, `--page-max-width` (listas) e `--page-form-width` (formulários). Toda página começa na mesma margem esquerda (`--content-gutter`); páginas de formulário limitam a largura, mas não se centralizam.

### Reuso de componentes

Regra de contribuição (v0.11 / 11.7):

1. **Use o componente existente** (`components/ui`: `Button`, `Field`, `Tabs`, `Card`, `Badge`, `Menu`...). Uma variante local de algo que já existe precisa de justificativa no PR.
2. **Crie um componente compartilhado quando o mesmo padrão, com o mesmo significado, aparecer pela segunda ou terceira vez** (ex.: cabeçalho de página, barra de busca e filtros, card de turma).
3. **Não abstraia por antecipação:** elementos parecidos com finalidades diferentes não viram um componente com muitas opções.
4. **Componentes consomem tokens**, nunca valores literais de cor, tamanho ou espaçamento.

As divergências corrigidas na 11.7 (cabeçalhos com 8px de diferença, cinco alturas de controle, superfícies com cor fixa) vinham de padrões reimplementados por tela. A extração de `PageHeader` e `Toolbar` é a etapa de primitivos da migração gradual da v0.12.

### Cor da turma

Cada cor tem `value` (superfícies escuras) e `lightValue` (≥ 4,5:1 em superfícies claras, pois a cor também aparece como texto). A classe `.classroom-accent-scope` resolve `--classroom-accent` conforme o tema; propriedades inline não podem ser sobrescritas por seletor, por isso o componente recebe `--classroom-accent-dark` e `--classroom-accent-light`. A Home da turma usa faixa sólida de 4px, borda a 40% e fundo a 12%. Fundos suaves usam `--classroom-tint` (sempre o valor vivo), porque derivá-los do tom escuro do tema claro deixava os painéis acinzentados; texto, borda e faixa usam `--classroom-accent`. Colisões conhecidas (Rosa × erro, Esmeralda × destaque do sistema) ficam para a nova paleta da v0.12.

## Hierarquia semântica

```text
h1 = título da tela
h2 = seção principal
h3 = card/recurso
h4 = subdivisão
```

`strong` e `span` não substituem headings quando existe hierarquia real.

## Controles

- alvo operacional: 40px;
- alvo confortável/touch: 44px;
- todos os controles precisam de `focus-visible`;
- estado selecionado deve combinar texto/forma/ícone, não apenas cor;
- ação destrutiva precisa de diferenciação e confirmação quando aplicável.

## Acessibilidade — Definition of Done

- navegação por teclado;
- foco visível;
- ordem de foco coerente;
- sem armadilhas de teclado;
- contraste funcional;
- zoom/reflow;
- `prefers-reduced-motion`;
- `prefers-contrast`;
- `forced-colors`;
- labels acessíveis;
- realtime anunciado de forma controlada.

O Timer não deve anunciar cada segundo em leitor de tela.

## Realtime

Usar `aria-live` apenas em mudanças semanticamente importantes: início/fim de Timer, mudança de step, abertura/fechamento de Buzzer, resultado final e erro operacional.

## Próximas migrações

1. Header e breadcrumb;
2. tabs da Arena;
3. buttons/icon buttons;
4. fields;
5. badges/status;
6. menus/popovers;
7. cards;
8. estados vazios;
9. Projetor e `/join`.


## Core UI Primitives — 12.3D.7B

Os primitives vivem em `frontend/components/ui/`.

- `Button`: ações textuais;
- `IconButton`: ações apenas por ícone, com label obrigatório;
- `Badge`: status curto;
- `Tabs`: navegação entre painéis equivalentes;
- `Menu`: ações secundárias/contextuais;
- `Breadcrumb`: localização hierárquica;
- `Field`: label, hint, erro e controle;
- `Card`: agrupamento visual sem impor heading;
- `EmptyState`: ausência de conteúdo com orientação;
- `RadioCard`: escolha única com semântica nativa de radio e superfície visual reutilizável.

Novas interfaces devem consumir esses primitives antes de criar padrões locais.
A migração do legado é progressiva para evitar uma refatoração big bang.


## Accessibility Pass — 12.3D.7C

O Design System passa a exigir:

- skip navigation para o `main`;
- `LiveRegion` para mensagens assíncronas relevantes;
- menus com navegação direcional e retorno de foco;
- diálogos com foco inicial, focus trap e retorno ao opener;
- ausência de anúncios por segundo do Timer;
- gate manual de zoom/reflow.

Mudanças realtime devem ser anunciadas por significado, não por frequência.


## Arena Visual Polish — 12.3D.7D

A Arena passa a ter uma camada de composição específica em
`styles/arena-polish.css`.

Essa camada pode organizar componentes existentes, mas não pode inventar
novos valores de tipografia, spacing ou controles quando já existir token.
Novas features devem preferir CSS Modules sob ownership do componente; `arena-polish.css` fica restrito a composição/hardening legado enquanto a migração avança.

Princípios aplicados:

- reduzir *card soup*;
- configuração deve parecer toolbar/configuração;
- ação principal deve ter maior peso visual;
- metadado não compete com conteúdo;
- layouts devem reflow antes de ficarem comprimidos;
- zoom alto deve se comportar como viewport estreito;
- responsividade não pode depender de esconder ações essenciais.

### Signature — identidade visual da turma
Aprovado pelo usuário em 02/12/2026. Card do Teach com campo cromático profundo derivado da paleta existente da turma, curvas SVG decorativas, símbolo configurado, título integral e indicadores reais. Rodapé neutro mantém estados semânticos (incluindo sessão em andamento), ação circular integrada ao botão de acesso e menu de ações independente com alvo de 44px. O grid usa até três colunas, duas em larguras intermediárias e uma em telas estreitas, sem esticar um único card além de 34rem. Não exibir "Sem código"; código interno existente permanece. Sem brilho permanente, sem nova imagem raster, sem campo de dados ou dependência. A decoração não representa progresso. Avatar do Teach circular de 44px, inicial como fallback atual; identificação dentro do menu alinhado abaixo do avatar. Ações existentes Configurações e Sair, sem fotografia ou opção de aparência inventada. O menu pode sobrepor conteúdo transitoriamente e deve devolver foco ao fechar. Chrome imersivo da Arena permanece fora deste escopo.

#### Signature v2 — fidelidade à proposta D
Revisão corretiva solicitada em 02/12/2026 após avaliação visual da homologação. Substitui a composição compacta de rodapé neutro: superfície cromática contínua, curvas SVG em toda a área, estado da turma acima do título, métricas junto da identificação, CTA circular claro de 56px na lateral e menu circular independente de 44px. Linha interna sutil separa o estado real da sessão. Em card estreito, título integral abaixo do símbolo/estado e CTA no fim do percurso visual. Grid de até três colunas em telas largas, duas em intermediárias e uma em estreitas, largura máxima de 42rem. Preservar paleta e símbolo configurados, código existente, contagens, integrações, indicador semântico de sessão ativa, acessibilidade, perfil circular e ações. Não introduzir status fictício. Fundo decorativo e contraste devem ser conferidos em captura real, não apenas em protótipo ou build.

#### Signature — refinamento final e categoria visual na criação
Revisão de 02/12/2026. Card assume apenas identificação e acesso à turma: remove menu de ações e faixa lateral permanente, mantém contorno de seleção/foco, CTA de 60px, rótulo Acessar turma no desktop e composição móvel, métricas secundárias e indicador textual de sessão sem cápsula. A edição, aparência, arquivamento, reativação e exclusão permanecem em Gerenciar turma, acessível também para turmas inativas. Preservar grafismos e paleta existentes. No primeiro passo da criação, Categoria visual seleciona um preset do catálogo de oito ícones existentes, com prévia imediata. Geral e outras áreas usa project como padrão para novas turmas; não altera turmas existentes. Persistir apenas themeIcon pelo contrato atual, não uma categoria acadêmica. Ícone e cor continuam editáveis em Gerenciar turma. Não inventar símbolos de áreas não suportadas ou alterar o domínio sem decisão específica.

### Ramuvi Symbols — Classroom v1 (02/12/2026)
O usuário aprovou o pack como parte da identidade da marca. Catálogo semântico de 16 símbolos SVG 24x24, traço 1,75, currentColor, sem icon font. Oito IDs legados preservados; novos IDs security, food, health, education, design, languages, environment e industry. Fonte canônica em frontend/lib/classroom-theme.ts, componente ClassroomSymbol e exportações editáveis em design/ramuvi-symbols. Teste de paridade catálogo/Java/SQL/arquivos SVG. V87 amplia a constraint; mantém default do backend e linhas existentes. Segue ADR-0041. A área de ensino é preset visual, não classificação acadêmica persistida. Não substitui ainda toda iconografia operacional do produto. Futuras alterações de geometria não mudam IDs.

### Modal de criação de turma
Formulário de uma etapa, foco inicial no nome, área visual e código interno, personalização recolhida, preview não interativo que reutiliza ClassroomSignature, duas colunas em desktop e coluna única em mobile, rodapé de ações persistente. Criar abre Home após atualização do domínio. Cadastro/importação de alunos ocorre na própria turma. Bloqueio síncrono de envios e fechamento durante operação; se POST confirmado e refresh falhar, retry apenas da leitura. Resultado incerto de POST impede repetição automática e orienta consultar lista. Não há garantia de idempotência distribuída para requisições cuja resposta se perdeu. Modal compartilhado recebe opções de foco e bloqueio opt-in, sem alterar defaults dos outros consumidores.

### Configurações gerais — documento contínuo e Ramuvi Interface v1
Decisão do usuário em 02/12/2026: preservar todas as seis seções em uma página, com navegação lateral sticky/âncoras, horizontal no mobile e indicação da seção visível. Mesma largura externa para todos os painéis; limitar a largura de controles internos conforme a função, e não a seção. Perfil circular, hierarquia de títulos única, superfície neutra e integração em linhas compactas. Seletor de tema com padrão Sistema e navegação por setas/Home/End. Acesso por inatividade distingue autenticação de sessão da Arena. Exportação JSON é snapshot dos dados carregados, não backup integral; validação é estrutural básica, sem restauração. Demonstração fica somente em build de desenvolvimento, sem alegar nova autorização backend. Estado do sistema consulta /api/health/ready e informa última verificação pontual, versão/revisão efetivas quando disponíveis; falha de consulta não implica indisponibilidade confirmada de cada serviço. Não inventar conectividade WebSocket.
Ramuvi Interface v1: 15 SVGs operacionais em design/ramuvi-interface, catálogo canônico frontend/lib/interface-symbols.ts e InterfaceSymbol.tsx. Grade 24x24, traço 1,75, currentColor, paridade automatizada. Complementa os 16 símbolos Classroom. Integrações usam símbolos funcionais neutros enquanto assets oficiais de fornecedores não são aprovados; não usar logotipos improvisados como oficiais.

### Mobile Experience — superfícies e overlays (02/12/2026)
No Teach, o workspace móvel (<1024px) é uma superfície de documento sem borda externa, não um card contendo cards. Em telefones até 640px, a área de conteúdo da turma possui um único gutter de 16px, respeitando safe areas. Identificação da turma integrada à página, tipografia proporcional, resumo e integrações em linhas com divisórias. Preservar Signature e painel operacional da Arena como superfícies de destaque. Sessão ativa mantém o indicador semântico live, mas não um fundo de alerta integral. Overview: métricas agrupadas com geometria uniforme, cabeçalho compacto, busca e ordenação na mesma linha, três filtros visíveis e alvo de ordenação de 44px com select nativo. Bottom nav mantém cinco destinos, altura-base de 56px e safe area existente, sem cápsula de seleção excessiva. Perfil usa camada do cabeçalho z-dropdown abaixo do modal; preserva Menu compartilhado e foco, não exige Portal nesta fatia. Validar hit-testing real, não apenas bounding boxes. Ícone sort complementa Ramuvi Interface (16 operacionais + 16 Classroom). Falha de consulta de integração não é ausência confirmada de vínculo.

### Refinamento da hierarquia visual do Teach — v0.14

A proporção 70–20–10 é uma referência qualitativa, não uma meta de pixels. Cards de turma usam superfície neutra do tema e texto semântico. A cor escolhida pelo professor identifica faixa superior, símbolo, seta e grafismos de baixa opacidade; o estado de sessão usa a cor semântica live independentemente da turma. O alvo de interação é o card completo, não a seta decorativa integrada ao canto inferior direito (88 × 36 px). A criação reutiliza a Signature; a prévia de aparência usa a mesma linguagem compacta.

Catálogos usam busca flexível, filtro por ícone e ordenação independente. Biblioteca agrupa situação, assunto, tag e idioma em diálogo acessível com edição temporária e aplicação explícita. Cancelar não altera os filtros aplicados. Limpar filtros não redefine a ordenação. Falha de consulta não é catálogo vazio; resposta obsoleta não substitui a mais recente. Estados vazios dispensam contornos e ações redundantes.

Jornadas: duas colunas acima de 70rem; em larguras menores, apenas catálogo ou editor, nunca ambos empilhados. Retorno explícito preserva filtros e restaura foco e rolagem; descarte de alterações locais ou liberação não aplicada exige confirmação. Operação em andamento bloqueia retorno/troca. Não altera contratos de publicação, regras de progresso ou persistência. Proteção de saída global do Teach permanece fora deste incremento.

#### Signature — ação integrada (opção 2)

Aprovada em 04/12/2026: curva contínua em SVG no canto inferior direito, preenchimento localizado com 12% da cor da turma, seta de 20px e divisor neutro acima do status. Geometria compartilhada entre cards e prévia de criação; sem botão aninhado, foco único no card, sem translação da superfície e com movimento reduzido respeitado.

### Arena — navegação contextual unificada (I10, revisão da opção D)

Aprovada para implementação em 07/12/2026. No mobile até 48rem, o cabeçalho da sessão reúne símbolo e contexto da turma, projeção global em largura integral (mín. 44px), e título seletor da dinâmica com o glyph específico e alvo mínimo de 58px. O seletor é um heading semântico com botão que abre o painel inferior acessível existente. O título e o ícone duplicados do DynamicHeader ficam ocultos apenas nesse contexto; descrição, categoria específica, status, progresso e ações são preservados. Ajustes do sorteio ao lado do título, quando disponíveis. Menu compartilha o registry do desktop e permite Sair da dinâmica (retorna ao roteiro sem encerrar a sessão). Desktop e tablet acima de 48rem preservam rail persistente, título contextual e projeção no header operacional, sem dropdown redundante. Timer, presença, equipes, ranking/placar e pontuação permanecem ferramentas sobre a dinâmica, com estado e contratos existentes. A projeção controla a janela, não concede visibilidade a dados privados; manter opt-in contextual. Sem alteração das permissões, ciclo de vida ou backend. Ver docs/v0.14/I10_ARENA_UNIFIED_NAVIGATION.md. Histórico anterior em docs/v0.14/I_ARENA_NAVIGATION_OPTION_D.md.

### Arena — refinamento operacional (I10.1)

Na Arena mobile, barra global Projeção (indicador circular de estado) + stop (danger suave, glyph sólido, alvo >=44px), seguida de divisor horizontal. Seletor contém título da dinâmica e chevron; ajustes sem chevron, com mesma altura mínima 52px, fundo, borda e raio do seletor, gap 8px. Gutter único de 12px até 430px e 16px até 768px, respeitando safe areas. Desktop preserva rail e confirmação comum. Ajustes de sorteio compactos (inline no mobile, painel contextual no desktop), dois selects, regras sob disclosure. Grid + Spotlight incorpora progresso da rodada no botão primário; não alterar o algoritmo ou a semântica da Roleta. Encerrar exige modal e resposta autoritativa; cancelar não muta sessão. Ver docs/v0.14/I10_1_ARENA_OPERATIONAL_REFINEMENT_PLAN.md.


### Navegação modular — família E

Back/forward/expand/collapse usam símbolos canônicos Ramuvi Interface, eixo segmentado e terminação transversal. Usar texto para indicar destino em retornos contextuais, ícone decorativo com alvo no controle, preservar chevron para detalhes e X para fechamento. Arena mobile mantém logo (Turmas) e Voltar para a turma (Home da turma), sem seta isolada. Não confundir navegação com ordenação, transferência ou mudança de versão.

### Ramuvi Interface v2 — E Marco Segmentado (04/12/2026)

Decisão aprovada: substituir os controles direcionais locais pela versão Marco Segmentado (ponta em três segmentos, barra de destino à frente); manter back/forward já aprovados. X com quatro braços separados; grade de ferramentas modular. Entry/logout de portal; settings, filter, search, activities e journey refinados; add preservado. Catálogo operacional de 40 IDs/40 SVGs (inclui alias chevron-down de expand), mais 16 símbolos Classroom sob a mesma gramática 24×24/1,75/currentColor. Preservar IDs e contrato de Classroom. Não modificar Marco institucional C4.3, lockups, paleta ou ouro da marca. Esta decisão substitui apenas as geometrias operacionais anteriores, não as regras de navegação.

Uso: DialogCloseButton compartilhado e glyphs equivalentes da Arena consomem InterfaceSymbol; grade de turmas continua distinta da grade de ferramentas. Feedback de pressão em fechar com token motion-fast e prefers-reduced-motion, sem animação contínua. Animações expressivas futuras dependem de protótipo/aceite. Validação automatizada não substitui legibilidade em dispositivo físico. Migração dos demais glyphs de domínio é incremental.

### Ramuvi Motion — piloto de navegação por gestos (04/12/2026)

Arena mobile até 48rem: nome completo da turma clicável, sem seta ou texto de retorno no header; alternativa textual no menu, desktop preservado. Browser usa gestos nativos e History API. PWA instalada até 40rem tem gesto complementar em superfícies explícitas Home/Sorteio sem operações pendentes; bordas nativas, rolagem, zoom e controles excluídos. Autorizar somente entradas internas adjacentes observadas na mesma turma; deep link/reload seguro. Feedback de deslocamento discreto, reduced motion. Não estender a editores antes de validar rascunhos e dispositivos físicos. Detalhes em v0.14/I_GESTURE_NAVIGATION_PILOT.md.

### Ampliação operacional v0.14 · 05/12/2026

48 IDs/SVGs no Ramuvi Interface, incluindo play, pause, stop, resume, home, eye, eye-off e live; os 16 símbolos Classroom e lockups permanecem. A ação do card continua acessar a turma; estado de sessão é independente. Pausa existe exclusivamente no cronômetro. Navegação pública de login: logo clicável e Página inicial no rodapé, alternância de ambiente sem alterar autenticação. Controles mantêm nome acessível e feedback discreto.

### Layout adaptativo de Gerenciar turma · 05/12/2026

A partir de 1200px CSS, usar documento contínuo com navegação lateral sticky e seções completas. Ação Gerenciar turma na extremidade direita da navegação contextual, separada do tablist, disponível em Início, Jornadas e Atividades; sem interferência na Arena. Abaixo desse limite, manter índice e detalhe por rota, ação Gerenciar turma no final da Home em largura integral. Preservar um único contrato de dados, estados e permissões. Não universalizar regras de compactação mobile; homologar também desktop, temas e transição de breakpoint. Ver `docs/v0.14/I7_HOMOLOGACAO_LAYOUT_ADAPTATIVO.md`.

### Open Workspace / Ambient — Teach desktop (05/12/2026)

A partir de 1200px CSS, o workspace contextual de Início, Jornadas e Atividades permanece estruturalmente no DOM, sem borda, raio, sombra ou superfície opaca. O conteúdo e a navegação usam somente o gutter externo do main. Gradiente ambiental radial no main, com os tokens oficiais C4.3 `--theme-accent` (petróleo #075f60 em claro e #3cc7bf em escuro), intensidade inicial de 8% e 11%, respectivamente, desvanecendo até transparência. Ouro reservado ao Marco; sem cor nova na paleta. Símbolo da turma mantém geometria, cor configurada, opacidade de 7% e caráter decorativo. Preservar cards funcionais, separadores, navegação contextual e ação Gerenciar turma. Abaixo de 1200px, manter layout anterior. Não alterar Arena imersiva, Biblioteca global, Learn ou regras de negócio.

### Teach — Home operacional e interação acessível (05/12/2026)

A Home adota regiões de Organização e Acompanhamento em 60/40 a partir de 1200 CSS px, sem cards externos adicionais. Arena e avisos/ingresso permanecem em largura integral. Compacto preserva sequência e gerenciamento inferior. O botão Abrir Arena navega (InterfaceSymbol entry, conforme I08), Play inicia efetivamente sessão; Resume representa retorno à sessão existente. Abas usam ativação manual por Enter/Espaço, setas/Home/End para foco, tabIndex selecionado e associação tab/tabpanel; Arena e gerenciamento são ações separadas. Contador zero não recebe badge. XP é pontuação, não medida de competência. Integrações: erro de verificação e conexão com problema nunca equivalem a ausência; atenção prevalece em conexões mistas. Ausência confirmada é omitida da Home desktop, com acesso preservado em Gerenciar turma, e permanece visível no compacto. Gradiente C4.3 e símbolo personalizado preservados.

### Teach — Catálogo operacional de turmas (05/12/2026)

Desktop a partir de 1200 CSS px: faixa de quatro métricas sem cards, com divisores e escopo explícito; destaque semântico de sessão somente quando existe sessão ativa. Matrículas contam vínculos ativos em turmas ativas; Atividades abrangem todas as turmas; a faixa é independente de filtros. Busca, filtro e ordenação formam uma região de até 42rem, com total de resultados à direita. Grid intrínseco com trilhas mínimas de 30rem, cards até 42rem, tratamento específico de uma ou duas turmas e sem limite artificial de três colunas em ultrawide. Preservar layout compacto abaixo de 1200px, Marco Segmentado, símbolos e cor personalizada. Rótulo Acessar turma no hover/foco desktop, sem criar segundo controle. Ícones de metadados reutilizam Ramuvi Interface. Estados vazios têm uma única ação de limpar filtros.

### Consolidação I04 — responsabilidade por superfície (05/12/2026)

O catálogo Teach (`OverviewView`, `ClassroomSignature`) tem proprietário único para composição, métricas, busca e grid: `styles/classroom-overview.css`. `teach-mobile.css` trata shell, workspace e controles transversais; `mobile-reflow.css` trata reflow geral e Arena; `ClassroomHome.module.css` mantém ownership local da Home. Não reintroduzir regras `.overview-toolbar-main`, `.overview-metrics` ou `.classroom-card-grid` nos demais arquivos. Reutilizar `StatusFilter` e `InterfaceSymbol`, cujo catálogo possui 50 IDs/SVGs desde I08; os 40 e 48 IDs das etapas anteriores são históricos. Preservar C4.3, 1200px adaptativo, 60/40 e Marco Segmentado. A referência Figma [registro de governança](https://www.figma.com/design/gWMkarPwmeFY15jr0Tr6DN?node-id=57-153) distingue pranchas históricas da implementação homologada b43cfcf5; novas pranchas editáveis e aceite físico permanecem pendentes.

### I05.1 — Biblioteca operacional e leitor compartilhado (05/12/2026)

Biblioteca preserva catálogo em lista e ação única de abrir, com Ramuvi Interface `add`/`forward`, metadados de origem/revisão/data também no compacto, busca até 42rem e títulos completos no leitor. Abaixo de 640px, dois botões de criação/importação compartilham uma linha quando não há terceiro recurso. Markdown mantém Leitura/Estrutura/Mapa e preferência por dispositivo; LINK/PLAIN_TEXT abrem leitura direta sem alterar essa preferência. Tabelas do leitor docente reutilizam o visualizador nativo do Learn, com estilos locais, scroll independente, Escape e retorno de foco; não estender controles de ampliação automaticamente a projeção ou editores. Diálogos preservam altura útil, scroll interno e foco ao substituir estados assíncronos. Carregando, erro e ausência confirmada são estados distintos; dados de uso vinculados ao ID/revisão e protegidos contra respostas atrasadas. Escrita bem-sucedida não deve ser reportada como falha por consulta complementar. Não alterar contratos de snapshots, mídia, permissões ou segurança de conteúdo.

### I05.2 — Jornadas: autoria consistente (05/12/2026)

Inserções de conteúdos e materiais da Biblioteca respeitam a posição e identidade do módulo de destino; novos módulos têm chave UUID estável durante autoria, com ID definitivo devolvido pelo servidor. O editor mostra a ordem real, sem sugerir drag-and-drop não implementado. Configurações independentes (liberação, cópia e offline), publicação e exportação não devem descartar alterações estruturais pendentes: salvar primeiro. Arquivamento e substituição integral também exigem liberação pendente resolvida. Diálogos de texto/Markdown pedem confirmação ao descartar alterações e bloqueiam fechamento durante escrita. Seletor da Biblioteca e acesso por código distinguem carregamento, erro e ausência confirmada; ações de código não são exibidas em Jornadas arquivadas. Alvos de reordenação e remoção de 44px, scroll interno de diálogos e tokens oficiais. Snapshots, regras de desbloqueio existentes, autorização e proteção de progresso permanecem contratos do servidor.

### I05.3 — Atividades: integridade da autoria e acompanhamento (06/12/2026)

A revisão e o salvamento exigem concluir ou limpar questão manual/JSON pendente; ambos os métodos seguem a validação comum do pacote e XP inteiro compatível com o contrato da API. O roteiro da Arena só é editável após leitura bem-sucedida; falha não representa roteiro vazio. Abrir roteiro de atividade inalterada não grava dados; caso existam alterações, a ação explicita o salvamento. Descarte do roteiro elimina o rascunho e exige nova leitura. Escritas independentes de disponibilidade bloqueiam controles do editor enquanto pendentes. Entregas distinguem erro, carregamento e ausência real; atualizar invalida seleção e ações antigas. Em telas até 900px, registros de entrega se apresentam em lista compacta com metadados identificados e ação de correção visível. Filtros representam seleção de estado, não navegação por abas. Preparação em lote mantém o resultado visível após atualização, sem publicar notas automaticamente. Preservar contratos de versão, autorização, XP, entrega e avaliação.

### I05.4 — Arena: sincronização degradada e recuperação (06/12/2026)

Hidratar as dinâmicas por consultas independentes no `useArenaRealtime`; resposta GET obsoleta não sobrescreve evento ou comando posterior no mesmo canal. Reconnect consulta novamente sessão e participantes, nunca repete escrita. Comunicar sincronização parcial/indisponível sem transformar falha em vazio confirmado. Enquanto dinâmica estiver sem leitura confirmada, ocultar controles e manter rascunho local montado; permitir nova consulta. Timer tem leitura centralizada mesmo com ferramenta fechada, bloqueia comandos sem estado confirmado, reconcilia falhas por GET e mantém erro de comando no contexto, sem toast sobrepor controles. Se criação foi confirmada mas início falhou, retomar o Timer existente. Fechamento da ferramenta bloqueado durante comando. Projetor confirma presença local pelo código vigente, nunca presume abertura por `window.open`; pendência anterior não bloqueia novo código. Preservar chrome, sete destinos principais, tokens, som local e regras de pontuação e equipes. Validação física e sincronização integral com servidor continuam gates separados.

### I05.5 — Learn: confirmação de progresso e disponibilidade offline (06/12/2026)

O leitor só anuncia conclusão/conquistas e avança quando a resposta confirma o conteúdo COMPLETED na Jornada correta; resposta inconsistente exige consulta GET explícita, sem replay automático de POST. Percurso rejeita ID divergente. Atalhos de navegação não interferem com diálogos modais. Prazo individual do catálogo usa âncora serverNow e tempo monotônico local, sem conceder autorização de tentativa pelo cliente. Download/sincronização offline exigem capacidade explicitamente enabled e schema v3; leitura local continua acessível independentemente de nova autorização de download, com senha e validade existentes. A lista local diferencia consulta, erro e vazio confirmado; operações concorrentes não reaplicam respostas ultrapassadas. Conquistas são exibidas em ordem de chegada, sem interceptar controles do leitor. Preservar Lista/Trilha, marca, proteção de conteúdo, contratos de progresso e criptografia.

### I05.6 — Superfícies transversais: camadas e interação (06/12/2026)

Modais de aplicação que usam `useModalKeyboard` compartilham a ordem das camadas, isolamento do fundo por inert, recuperação de foco após alteração assíncrona e Escape restrito à camada ativa. Diálogos nativos e componentes especializados mantêm contratos próprios. Drawer da Arena, tela cheia do Timer e reautenticação adotam a mesma base; reautenticação tem prioridade e não pode ser dispensada por Escape. Menus mantêm itens fora do Tab sequencial, setas/Home/End, Escape local e saída para o fluxo do trigger; filtros controlados fecham ao perder foco. Notificações usam tokens e texto sem captura de ponteiro; confirmação explícita do erro permanece fora do fundo inerte, com anúncios montados. Field compõe descrições/erro sem apagar atributos fornecidos. Compartilhamento protege o token retornado uma única vez contra fechamento ou nova geração durante a escrita. Preferência de inatividade impede escrita simultânea e exige leitura após resposta ambígua. Preservar contratos de rascunhos, permissões, API e retenção; acessibilidade assistiva física continua gate separado.

### I08 — Iconografia C4.3 e landing pública (07/12/2026)

Aprovado pelo responsável para aplicação em homologação. 50 símbolos Interface e 16 Classroom; menu assimétrico 18:12, close segmentado, access-caret triangular (preenchimento contextual no card de turma), entry para abrir Arena, play para iniciar e resume para retomar. Na landing, CTAs usam forward, conector expand, trilha check/play e FAQ add/collapse. Grade 24 × 24, stroke 1,75, currentColor, alvos de toque >=44 px e reduced-motion. Não alterar o Marco institucional, paleta, lockups ou fontes. Catálogo vetorial e prancha HTML em design/ramuvi-interface/; fonte canônica frontend/lib/interface-symbols.ts. Ver docs/v0.14/I08_LANDING_ICONOGRAFIA_POLISH.md. Validação física permanece pendente.

### Arena — interação mobile (I10.2, implementação local)

Na Arena mobile, barra global Timer + Projeção + stop, divisor horizontal e seletor composto com ajustes: superfície única, divisor interno, altura mínima 60px e dois alvos independentes. Sem ajustes, seletor ocupa toda a largura. Timer mostra estado e contagem regressiva derivada do snapshot da sessão, abre o painel existente sem mutação; tempo decorrido permanece em informações secundárias. Grid + Spotlight possui um único CTA inferior persistente, reserva no fluxo medida pela altura real do dock + 12px, safe area uma vez. Desktop mantém rail e CTA no fluxo; Roleta preservada. Estado da validação em docs/v0.14/I10_2_ARENA_MOBILE_INTERACTION_PLAN.md.
