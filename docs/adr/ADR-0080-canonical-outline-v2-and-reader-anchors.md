# ADR-0080 — Outline canônico v2 e âncoras consumidas pelo leitor

- **Status:** Aceito pelo responsável do projeto em 2026-11-26 (fechamento da v0.13.1, autorização A4). Implementado na v0.13.0 (I1).
- **Data:** 2026-11-24
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura · dados

## Contexto

- O backend (`ContentCanonicalizer`, `arena-outline-v1`) gera âncoras a partir do título **bruto** com um parser de linhas próprio: só ATX, qualquer indentação, cercas de 3 caracteres. A Biblioteca gera outras âncoras a partir do texto **renderizado** pelo remark. A navegação do outline usa o id do backend e falha quando divergem (v0.12.7 F-08).
- Projetor e aluno sincronizam pelo N-ésimo título; qualquer título que só um lado reconheça desloca a posição.
- A v0.13 introduz imagens e diagramas entre títulos e precisa extrair referências de imagem do Markdown no backend; um parser de linhas não distingue `![]()` em código de `![]()` real.

## Decisão

1. **Backend é a autoridade.** O canonicalizador passa a usar `commonmark-java` (core, conforme a especificação CommonMark, a mesma que o micromark/remark implementa) para encontrar títulos, com segmentação idêntica à do leitor para os invólucros `<aside>` do Notion. Regras em `docs/v0.13.0/CONTENT_SPEC.md` §1.
2. **`title` passa a ser texto puro** (o que o leitor exibe), e a âncora é o slug desse texto com sufixo que nunca colide.
3. **Versionamento explícito:** `PARSER_VERSION = "arena-outline-v2"`. Nada congelado é recalculado; `learning_resources.outline_json` (cache do rascunho) é regravado na próxima gravação.
4. **O frontend não gera slugs.** `lib/content-anchors.ts` associa o N-ésimo título renderizado ao N-ésimo nó do outline **somente se os textos coincidirem** (tolerante a `*_~`, compatível com v1) e entrega os ids ao `SafeMarkdown`, que os aplica por um plugin remark puro. Sem coincidência, sem id.
5. **Uma fonte de fixtures** (`backend/src/test/resources/content/outline-parity.json`) é lida pelos testes Java e TypeScript.

## Consequências

### Positivas

- Mesmo contrato para Biblioteca, Arena, projetor, aluno ao vivo e, na v0.13.1, Mind Map.
- O parser também serve ao I2 para extrair `ramuvi-asset:` com precisão.
- Ids estáveis no DOM permitem sincronizar por `id` em vez de por contagem.

### Custos e riscos

- Nova dependência de backend (`org.commonmark:commonmark`, sem dependências transitivas).
- Rascunhos editados após o deploy podem ter âncoras diferentes das v1 para títulos com marcação/links (era exatamente o caso quebrado). Publicações congeladas não mudam.
- Paridade depende de commonmark-java e micromark seguirem a mesma especificação; as fixtures detectam divergência em atualizações de dependência.

## Alternativas consideradas

- **Corrigir o parser de linhas:** reproduzir CommonMark (setext, listas, citações, blocos HTML, indentação) à mão é frágil e repetiria o problema.
- **Frontend como autoridade:** o backend precisa do outline para publicar, validar âncoras de navegação e (v0.13.1) para o mapa sem cliente.
- **Recalcular todos os outlines:** mudaria âncoras de publicações e comandos de seção já gravados.

## Critérios de validação

- [ ] Fixtures de paridade aprovadas em Java e TypeScript.
- [ ] Outline v1 congelado continua navegável.
- [ ] Regressões de projetor/follow/Biblioteca aprovadas.

## Relações

- ADRs relacionados: ADR-0059 (contexto canônico da Biblioteca na Arena), ADR-0078 (follow por âncora canônica).
- Substitui: nenhum
- Substituído por: nenhum
