# v0.14 · I1 · Fundamentos do Design System C4.3

Fatia de fundamentos do redesign v0.14. Troca a base visual (tokens, fontes, marca) sem mudar estrutura de telas, contratos de domínio, API, banco, autenticação ou feature flags. As telas são refatoradas depois, em fatias próprias (Home da turma no PR #205, Learn, Arena, Projetor, superfícies públicas).

## Decisões registradas (Wess, 02/12/2026)

| # | Decisão | Onde aparece nesta fatia | Pendente |
|---|---|---|---|
| 1 | Placar por equipes como padrão; Top 5 individual anônimo como opção desabilitada por padrão; ranking pode ser desativado. | Nada. O domínio não tem equipes. | Fatia de domínio própria (modelo de equipe, migração, regras de formação, ADR). Até lá, nenhuma tela simula equipes. |
| 2 | Token semântico `--theme-live` integrado ao contrato existente. | `--theme-live` e `--theme-live-surface` nos dois temas, com alias `--ds-live`. | Aplicar nos estados "ao vivo" de Teach, Arena e Learn. |
| 3 | Nomenclatura: preservar Teach, Learn, Arena, Ao vivo, Jornada e Biblioteca; padronizar "aula" na interface; manter contratos técnicos internos. | Nada (sem mudança de texto). | Revisão de textos por tela, junto de cada fatia. |
| 4 | Projetor escuro como padrão, com alternativa clara reversível e independente do tema pessoal do professor. | Tokens `--projector-*` com bloco escuro em `:root` e variante `[data-projector-theme="light"]`, fora de `html[data-theme]`. | Migrar os ~69 literais de cor do `ProjectorView.module.css` para `--projector-*` e expor o controle claro/escuro no projetor (fatia Projetor). |

Decisões de 01/12 que esta fatia implementa: tema Sistema como padrão com fallback claro; identidade C4.3 aceita (paleta carbono, marfim, petróleo e ouro; símbolo Marco; Bricolage Grotesque, Inter e JetBrains Mono).

## O que mudou

- **Tokens** (`styles/theme.css`, `styles/tokens.css`): valores C4.3 nos nomes existentes `--theme-*`/`--ds-*`. Tokens aditivos: `shell`, `on-shell`, `on-shell-muted`, `focus`, `focus-on-shell`, `marco`, `marco-ink`, `marco-mark`, `success(-surface)`, `warning-surface`, `danger-surface`, `info(-surface)`, `live(-surface)`. Escala `--type-*` (caption a h1) e `--font-family-display`.
- **Ouro** é reservado à marca e a destaques (`--ds-marco*`). A ação primária continua petróleo.
- **Foco** usa `--ds-focus` (azul), distinto do acento.
- **Fontes** locais em `public/fonts` (OFL 1.1), `font-display: swap`, sem requisição externa. Títulos `h1–h3` usam a fonte de display.
- **Tema**: Sistema segue o aparelho; sem preferência ou com erro, claro (script inline do `layout.tsx` e `lib/theme-preference.ts`).
- **Cores legadas**: ~190 literais do verde antigo e o texto escuro fixo sobre acento migrados para tokens.
- **Marca**: `RamuviMark` desenha o símbolo Marco (arco em `currentColor`, losango em `--ds-marco-mark`). As marcas em texto "R"/"A" do ingresso, Arena, Learn e projetor passam a usar o símbolo sobre placa carbono. Favicon, ícones PWA, manifesto e `offline.html` seguem o kit web C4.3. O cache do service worker sobe para `v0.14.0-c43-1`.
- **Landing**: as variáveis `--lp-*` apontam para os tokens; o azul-marinho candidato sai.

## Evidências

| Verificação | Resultado |
|---|---|
| `npm test` (675 testes, inclui `c43-foundations.test.ts`) | VERIFICADO, 675/675 |
| `npm run typecheck` | VERIFICADO |
| ESLint nos arquivos tocados | VERIFICADO, 0 erros (avisos preexistentes de `set-state-in-effect`) |
| Contraste dos pares de token (texto 7:1 ou 4.5:1, não texto 3:1) nos dois temas e no projetor | VERIFICADO por teste unitário |
| Capturas locais claro/escuro (landing, login Teach, Teach logado vazio, /join, /learn/login, privacidade, projetor) em 1280 e 390 px, sem overflow horizontal | VERIFICADO em ambiente local com backend e Postgres nativos |
| axe/e2e completos | NÃO VERIFICADO localmente (sem Docker); depende da CI do PR |
| Conformidade WCAG integral | NÃO SE APLICA a teste automatizado; não declarada |

## Pendências conhecidas

- `ClassroomHome.module.css` não foi tocado para não conflitar com o PR #205.
- O projetor ainda usa a própria paleta (fundo `#050a08`) fora dos tokens; fica para a fatia Projetor.
- A escala tipográfica legada (13 e 15 px) convive com a `--type-*`; a migração é por tela.
- Fundos escuros fixos em `globals.css` (`#0b1512`, `#0c1713` e similares) ainda existem em superfícies antigas do Teach; serão migrados por tela.
- O cartão Teach da landing no tema escuro usa `#23282b` local para separar do canvas.
