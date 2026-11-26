# v0.13.1 — Mind Map Explorer (I2/I3)

## 1. Objetivo

O Mapa da Biblioteca docente passa a ser um ambiente de exploração: selecionar um nó **mantém o mapa na tela** e abre a seção num painel de leitura ao lado. Antes, o clique trocava para a aba Leitura (`setViewMode("reading")`) e o contexto do mapa se perdia.

Escopo: Biblioteca docente. Learn, Arena, projetor e offline **não** ganham o explorador nesta release (nenhuma interface nova para alunos).

## 2. Fonte de verdade

- O mapa é uma **projeção** do outline canônico (`outline_json`, `arena-outline-v1`/`v2`) da revisão atual do material. Não há árvore persistida, progresso, editor de mapas nem domínio de Mastery.
- Âncoras vêm só do backend (ADR-0080). O frontend não gera slug (`lib/content-explorer.ts` não cria âncoras — verificado pelo contrato v0.13.1).
- Revisões históricas (snapshots) não usam o explorador nesta release; quando usarem, o outline deve ser derivado do corpo congelado com o parser registrado (CONTENT_SPEC v0.13.0 §5), nunca do corpo editável atual.

## 3. Leitura: decisão de segmentação

| Alternativa | Avaliação |
| --- | --- |
| **Corpo inteiro no painel + rolagem até a âncora** | Reutiliza `AnchoredMarkdown → SafeMarkdown` sem nenhum contrato novo; blocos de código, tabelas, HTML estático, Mermaid e destaques nunca são cortados. **Escolhida.** |
| Renderizar só a seção selecionada | Exigiria um contrato de segmentação confiável no backend (offsets por título). Divisão por regex no frontend fragmentaria código/tabelas/HTML. Rejeitada. |

O painel rola de forma independente (só o contêiner do painel; a página e o mapa não se movem). Um *scroll spy* marca no mapa o tópico que está no topo do painel.

## 4. Estado (local, sem store global)

| Conceito | Onde |
| --- | --- |
| Nó selecionado | `selected` (âncora principal do nó) |
| Âncora ativa (leitura) | `activeAnchor` (scroll spy) |
| Expansão | `expanded: Set` — preservada ao abrir/fechar/maximizar o painel e ao alternar Mapa/Conteúdo no celular; selecionar expande só os ancestrais |
| Posição e zoom | `zoom` (CSS `zoom`, passos 50–125%, "Ajustar") e posição de rolagem salva antes de ocultar o mapa e restaurada ao mostrá-lo |
| Visibilidade/dimensão do painel | `panelOpen`, `maximized`, `panelShare` (30–70%; preferência do aparelho em `localStorage`, com `try/catch`) |

O mapa é ocultado com `hidden` (não desmontado) para não perder estado.

## 5. Redundância entre nós

Causa encontrada: um módulo só com introdução vira um item com o mesmo título (`addMarkdownSection`), e a exportação Jornada → Biblioteca escrevia `## X` + `### X`.

- **Projeção:** um nó cujo **único** filho tem título equivalente (`comparableTitle`, sem diferenciar maiúsculas) é mostrado uma vez; o nó mantém a âncora do pai (seção que contém a do filho) e guarda a do filho (`anchors`), então selecionar ou o scroll spy em qualquer uma marca o mesmo nó. Irmãos homônimos e filhos com título diferente nunca são fundidos. Nenhum título é removido do documento.
- **Exportação:** módulo cujo único conteúdo tem o título do módulo é escrito uma vez (H2). A importação o lê de volta como o mesmo módulo/etapa (`JourneyLibraryExportIT`).

## 6. Interação, responsividade e acessibilidade

| Requisito | Implementação |
| --- | --- |
| Desktop | Mapa e painel lado a lado (`grid`), divisor ajustável, larguras mínimas (16rem / 18rem), altura limitada à janela, rolagem independente |
| Tablet / celular (< 900 px) | Sem dois painéis comprimidos: alternância **Mapa / Conteúdo**; "Voltar ao mapa" restaura rolagem e foca o nó selecionado |
| Painel | Fechar, Maximizar/Restaurar, seção anterior/próxima, imagens e diagramas com a ampliação existente (`ContentImage`) |
| Teclado | Nós são botões (Tab); divisor `role="separator"` com `aria-valuenow` e setas/Home/End (Shift = passo maior) — alternativa ao arraste (WCAG 2.5.7); Esc fecha o painel (ou volta ao mapa no celular) sem interferir no diálogo de zoom |
| Leitor de tela | Região "Mapa do conteúdo"; painel rotulado pelo título da seção; `aria-current` no nó selecionado; anúncio `aria-live` "Seção X aberta no painel de leitura" |
| Feedback | Material sem títulos: estado vazio explicativo; âncora não encontrada: aviso no painel ("seção não localizada… conteúdo completo") |
| Movimento reduzido | Rolagem suave desativada; animação de ramos já respeitava |
| Áreas de toque | Controles com `--control-height` (44 px) |
| Texto | Removido "Não representa Mastery nem taxonomia global" (irrelevante para o professor) |

Design System preservado (tokens `--ds-*`, mesmos botões); nenhum redesign.

## 7. Fora do escopo

Explorador em Learn/Arena/projetor/offline; edição do mapa; mapa de revisões históricas; segmentação por offsets no backend.
