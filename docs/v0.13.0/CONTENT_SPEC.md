# v0.13.0 — Especificação de conteúdo

Estende `docs/CONTENT_CANONICAL_MARKDOWN.md`. Markdown (CommonMark + GFM) continua sendo **a** fonte canônica; nada aqui cria formato proprietário de documento.

## 1. Outline canônico `arena-outline-v2` (I1 — ADR-0080)

O backend é a autoridade sobre títulos e âncoras. O frontend **não calcula slugs**: consome `outline[].anchor`.

### 1.1 Segmentação

O corpo é dividido exatamente como o leitor o renderiza: os invólucros `<aside>…</aside>` exportados pelo Notion separam segmentos (regra de `frontend/lib/notion-callout.ts`, portada para `content/NotionAsides.java`). Cada segmento é interpretado como um documento CommonMark independente, na ordem.

### 1.2 Títulos

- Títulos são os nós *heading* CommonMark do segmento: ATX **e setext**, inclusive dentro de listas e citações.
- Não são títulos: linhas em blocos de código (cercado de qualquer comprimento ou indentado), blocos HTML, tabelas, imagens, figuras e diagramas. **Mídia nunca cria seção.**
- **Título exibido (`title`)** = texto puro que o leitor mostra: concatena texto e código inline; descarta marcação, URLs de links, HTML inline e texto alternativo de imagens; quebras viram espaço; espaços colapsados; aparado.
- Título com texto vazio não entra no outline (nem recebe âncora no leitor).

### 1.3 Âncora

`slug(title)`: NFD → remove marcas combinantes (`\p{M}`) → minúsculas (`Locale.ROOT`) → toda sequência fora de `[a-z0-9]` vira `-` → apara `-` → vazio vira `secao`. Repetições recebem `-2`, `-3`… **e o sufixo nunca colide** com uma âncora já emitida (se `a-2` já existir, o próximo `a` vira `a-3`). Formato garantido: `[a-z0-9]+(-[a-z0-9]+)*`, ≤ 220 caracteres (limite já exigido por `MaterialPublicationService`).

### 1.4 Nó do outline (inalterado)

```json
{ "level": 2, "title": "Seleção com WHERE", "anchor": "selecao-com-where",
  "sectionPath": ["SQL", "Seleção com WHERE"], "children": [] }
```

### 1.5 Compatibilidade

- `parser_version` passa a ser `arena-outline-v2` para tudo o que for canonicalizado a partir do I1.
- **Nada já congelado é recalculado:** `arena_material_publications.outline_json` (e as âncoras de navegação ao vivo gravadas em `arena_material_section_commands`) mantêm v1. Snapshots da Biblioteca não guardam outline.
- `learning_resources.outline_json` é cache derivado do rascunho editável; é regravado em v2 na próxima gravação do recurso. Não há migração em massa.
- O leitor aceita outlines v1 e v2 com a mesma regra (§1.6), por isso publicações antigas continuam navegáveis.

### 1.6 Contrato do leitor

`lib/content-anchors.ts` interpreta cada segmento com o mesmo parser do `SafeMarkdown` (remark + GFM), lista os títulos não vazios na ordem e associa o N-ésimo título ao N-ésimo nó do outline achatado **somente se os títulos coincidirem** (comparação tolerante a `*_~` e espaços, para aceitar títulos v1). A associação vira `id` no elemento `h1–h6` via plugin remark puro (sem efeito colateral de renderização). Sem coincidência, o título fica sem `id` — nunca se adivinha outra âncora. A sincronização (`materialHeading`) localiza o título por `id` dentro da região do leitor.

### 1.7 Paridade

`content/fixtures/outline-parity.json` (fonte única, lida pelos testes Java e TypeScript) cobre: repetidos, acentos, Unicode não latino, pontuação, links, código inline, ênfase, setext, H1–H6, `#######`, sem títulos, Markdown inválido, cercas de comprimento 3/4/`~~~`, código indentado, títulos em lista/citação, imagens e diagramas entre títulos, `<aside>` do Notion, colisão `a`/`a-2`.

## 2. Referência lógica de mídia (I2/I3 — ADR-0081)

```markdown
![Diagrama de arquitetura](ramuvi-asset:8f0c1f6e-0b6a-4a55-9d4c-2c9f5c3d1e77 "Legenda opcional")
```

- `assetId` é um UUID aleatório emitido pelo backend; independe de caminho, disco, VPS e hash. O título Markdown opcional é a legenda.
- Texto alternativo é o `alt`; `alt` vazio (`![](…)`) declara imagem decorativa.
- Esquemas aceitos em `![]()`: **somente** `ramuvi-asset:`. Qualquer outro destino de imagem continua não renderizado (postura de `safeContentHref`).
- O professor nunca digita a referência: o editor a insere (upload, colar, importação).

## 3. Diagramas (I6)

Bloco cercado ` ```mermaid `. O código é a fonte canônica; o SVG é projeção descartável gerada no cliente. **Implementado no I6** com `mermaid` 12.3.0 (local, `import()` sob demanda): `securityLevel: "strict"`, `htmlLabels: false`, `maxTextSize` 20.000, `maxEdges` 500, `suppressErrorRendering`, chaves de segurança/tema em `secure`; o conteúdo perde `%%{init}%%`, front-matter `config` e `click`; tipos permitidos: flowchart/graph, classDiagram, sequenceDiagram, erDiagram, stateDiagram(-v2), architecture-beta, gantt, pie, timeline, journey. O SVG gerado é exibido como `<img src="blob:">` (sem script, sem rede) e a CSP não muda. Ação "Diagrama" no editor insere um modelo. Um diagrama é um bloco de código para o outline (não cria seção). Descrição acessível: primeira linha `%% alt: <texto>` (comentário Mermaid, ignorado pelo renderizador) ou, na ausência, o tipo do diagrama.

## 4. HTML estático (I7)

**Implementado no I7 (ADR-0082):** HTML só é interpretado dentro de um bloco cercado ` ```html-static `. A gravação recusa blocos fora da allowlist (com o motivo, sem reescrever o texto) e o leitor reconstrói elementos React por uma allowlist independente (`DOMParser` inerte; nunca `dangerouslySetInnerHTML`). HTML em qualquer outro lugar continua ignorado (`skipHtml`), então conteúdo histórico não muda. Elementos: `p div span strong em b i u s br hr small mark code pre sup sub blockquote ul ol li dl dt dd table caption thead tbody tfoot tr th td figure figcaption details summary abbr img`; atributos `colspan/rowspan` (1–100), `scope`, `open`, `start`, `abbr[title]`, `img[alt]`, `img[src]` só `ramuvi-asset:`. O bloco nunca cria seções.

## 5. Contratos para o Mind Map Explorer (v0.13.1)

- O mapa lê o `outline_json` **congelado** da cópia que o usuário está autorizado a ver (publicação, estágio, snapshot) e nunca reinterpreta o Markdown no cliente.
- Seleção de nó → `anchor` → leitor compartilhado rola para `id=anchor` dentro de sua região (contrato §1.6). O estado do mapa (zoom, foco) é local da tela e não é perdido ao abrir o conteúdo, porque o leitor é um painel irmão, não uma navegação.
- Mídia e diagramas aparecem no mapa apenas como conteúdo da seção a que pertencem; não são nós.
- Snapshots da Biblioteca **não guardam outline** hoje; a v0.13.1 deve derivá-lo do corpo congelado com o parser registrado (ou adicionar coluna aditiva), nunca do recurso editável.
