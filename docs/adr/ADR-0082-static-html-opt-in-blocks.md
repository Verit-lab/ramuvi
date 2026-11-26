# ADR-0082 — HTML estático por bloco explícito (`html-static`)

- **Status:** Aceito pelo responsável do projeto em 2026-11-26 (fechamento da v0.13.1, autorização A4). Implementado na v0.13.0 (I7).
- **Data:** 2026-11-25
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura · segurança · conteúdo

## Contexto

Professores precisam de estruturas que o Markdown não expressa bem (tabelas com células mescladas, figuras com legenda, blocos expansíveis, sobrescrito/subscrito). Até a v0.12.7 todo HTML é ignorado na renderização (`skipHtml`). Ligar HTML globalmente mudaria **em silêncio** a interpretação de materiais históricos (que podem conter HTML colado do Notion ou de exemplos) e ampliaria a superfície de XSS. Um novo `format` exigiria alterar as constraints `check` de três tabelas — mudança que o contrato de release classifica como destrutiva.

## Decisão

1. HTML só é interpretado dentro de um bloco cercado ` ```html-static `. Em qualquer outro lugar, HTML continua ignorado. Conteúdo histórico não contém o bloco, logo nada muda de interpretação.
2. **Fronteira de gravação (backend):** `HtmlStaticPolicy` analisa cada bloco (jsoup como parser) contra uma allowlist de elementos e atributos com validação de valores e **recusa** a gravação explicando os itens não permitidos — o texto do professor nunca é reescrito em silêncio.
3. **Leitor (frontend):** `StaticHtml` usa `DOMParser` (documento inerte) e reconstrói elementos React a partir de uma allowlist **independente**; elementos ativos são descartados com o conteúdo; desconhecidos são desembrulhados. Nunca `dangerouslySetInnerHTML`.
4. Allowlist: `p div span strong em b i u s br hr small mark code pre sup sub blockquote ul ol li dl dt dd table caption thead tbody tfoot tr th td figure figcaption details summary abbr img`; atributos `colspan/rowspan` (1–100), `scope`, `open`, `start`, `abbr[title]`, `img[alt]` e `img[src]` **somente** `ramuvi-asset:<uuid>`. Sem `style`, `class`, `id`, eventos, links, formulários, mídia externa nem títulos (o bloco nunca cria seções).
5. Imagens no bloco contam como referências de mídia (validação de existência e autorização contextual da ADR-0081).

## Consequências

### Positivas

- Nenhuma migration; nenhuma reinterpretação de conteúdo existente; CSP inalterada.
- Duas allowlists independentes: uma falha isolada não basta para XSS.

### Custos e riscos

- Rollback para v0.12.7 mostra o bloco como código (legível, não executado).
- O leitor offline (I8) precisa da mesma política para exibir o bloco.
- Allowlists duplicadas (Java/TypeScript) precisam evoluir juntas; testes de ambos os lados documentam o contrato.

## Alternativas consideradas

- **HTML global com sanitização:** reinterpretaria materiais históricos sem consentimento.
- **Novo `format` MARKDOWN_HTML:** migration destrutiva de constraints.
- **Sanitizar reescrevendo o corpo:** alteraria silenciosamente o que o professor escreveu.
- **rehype-raw + rehype-sanitize:** adicionaria um parser HTML ao bundle de todos os leitores; o `DOMParser` nativo basta.

## Critérios de validação

- [x] Fixtures permitidas e bloqueadas em Java e TypeScript.
- [x] HTML fora do bloco continua ignorado.
- [ ] E2E Chromium/WebKit.

## Relações

- ADRs relacionados: ADR-0080, ADR-0081.
