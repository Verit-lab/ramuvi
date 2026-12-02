# v0.14 — piloto de implementação: Home da turma (Teach)

Estado: implementação piloto em revisão, autorizada pelo responsável para começar no código. Não representa homologação visual, conclusão do I1/I2 ou autorização de implantação.

Baseline: main dce5e5c (v0.13.7 RC5 documental). Referências: [planejamento e decisões de produto](https://app.notion.com/p/429f3eb198c3816187d8c1af5ca7ff12), [PR #202](https://github.com/Verit-lab/ramuvi/pull/202). PRs #203 (duplicidade) e #204 (segurança de ingresso) abertos em trabalho separado; não duplicar alterações.

## Escopo

- P1/P4/P5: seção de ingresso na Home com estado retornado pela API; convite ativo sem segredo disponível tem mensagem explícita. Compartilhamento utiliza estado efêmero já existente e valida a vigência antes de copiar/exibir QR. Emissão, recuperação e revogação permanecem na gestão.
- P1: contagem de pedidos a partir do status; diálogo acessível reutiliza a fila de análise existente, sem outra implementação de regras de identidade. Atualização após decisão, ao fechar diálogo e por ação explícita.
- P9: reduzir peso do hero e substituir KPIs isolados por atalhos de Alunos e Atividades que preservam contagens reais.
- Preservar a capacidade Classroom Hub, a ação de Arena, o aviso de estudos, as integrações e as rotas. Nenhuma mudança de backend, configuração, flags ou dependências.
- C4.3: os estilos locais continuam a consumir os tokens semânticos existentes. Não substituir tokens globais ou fontes antes de reconciliar o kit visual, a escala tipográfica e os fundamentos no I1. O piloto permite avaliar estrutura e interação, não é entrega final da marca.

## Fatia 2 — fundação C4.3 + Home real (esta execução)

Modo: `refactor` com escopo autorizado (A2, edição no worktree `feat/v014-teach-home-pilot`). Sem commit, push, merge, deploy, rede, backend, flags ou dados. Risco L2 (comportamento visível da Home e do tema inicial).

Fonte: valores do `ds.css` dos protótipos v0.14 (Iteração 3) transcritos na instrução da execução. Proposta visual; marca aprovada; implementação piloto. Nenhum dado de exemplo do protótipo foi copiado.

Skills consultadas: `architecture-evolution` (`~/.agents/skills`). Não foram encontradas localmente `arena-dev-uiux`, `ui-ux-quality` nem `agentic-engineering-sdd` (nem `AGENTS.md`/`CLAUDE.md` no repositório); não foram usadas.

### O que mudou

1. **Tema inicial = sistema; claro, salvo se o sistema pedir escuro.**
   - `frontend/lib/theme-preference.ts`: `resolveTheme("system")` consulta `(prefers-color-scheme: dark)`; sem `window`/`matchMedia` (SSR) ou sem preferência do SO → `light` (antes: `dark`). Leitura do storage tolera exceção. Novo `THEME_BOOT_SCRIPT` (mesma regra) e `DARK_SCHEME_QUERY`.
   - `frontend/app/layout.tsx`: o script inline antes da pintura passa a ser `THEME_BOOT_SCRIPT` (fonte única; antes, regra duplicada e `catch` forçava `dark`). Valor inválido no storage vira `system`.
   - `frontend/styles/theme.css`: `:root` (sem atributo: SSR/sem JS) passa a carregar os valores do tema **claro**; o bloco escuro fica só em `html[data-theme="dark"]`. Nenhum valor existente foi alterado.
   - `ArenaApp.tsx` e `lib/student-preferences.ts`: os ouvintes de mudança do SO usam a mesma consulta (`dark`).
2. **Fundação C4.3 aditiva** (sem segundo DS; nenhum token existente mudou de valor):
   - `theme.css`, nos dois temas: `--theme-live`, `--theme-live-surface`, `--theme-success(-surface)`, `--theme-info(-surface)`, `--theme-warning-surface`, `--theme-danger-surface`, `--theme-focus`.
   - `tokens.css`: aliases `--ds-live`, `--ds-live-surface`, `--ds-success(-surface)`, `--ds-info(-surface)`, `--ds-warning-surface`, `--ds-danger-surface`, `--ds-focus`; `--font-family-display: "Bricolage Grotesque", <pilha sans>`.
   - `live` é par semântico próprio (estado ao vivo: texto e ponto), não alias de `danger`.
3. **Home real** (`components/teacher/ClassroomHome.tsx`, `ClassroomHome.module.css`):
   - Marcador ao vivo usa `--ds-live` no texto e no ponto (`.sessionKickerLive`, `.liveDot` com halo `--ds-live-surface`); antes, cor da turma.
   - CTA da Arena: texto `--ds-accent-contrast` (antes `#07110d` fixo), bordas e ícone derivados do contrato (antes `rgba(...)` verdes fixos), foco visível com `--ds-focus`.
   - Títulos (`h2` do hero e `h3` do ingresso) usam `--font-family-display`.
4. **Ingresso na Home** (`lib/classroom-home-ingress.ts` novo, `components/teacher/ClassroomHomeIngress.tsx`):
   - Regras em função pura testável `homeIngressView`.
   - Ativo ≠ recuperável. Ativo sem recuperação: "Convite ativo." + "O link continua válido para quem já o recebeu. Por segurança, ele não é exibido novamente." — sem sugerir gerar/substituir. Recuperável (apenas se a API disser `recoverable: true`): aponta para Gerenciar convite. A Home não revela link.
   - Recém-criado: Copiar/QR somente com o segredo efêmero desta aba e vigência igual à da API (regra preservada).
   - Sem convite ou expirado: CTA "Criar convite" (abre a gestão, que continua sendo a única a emitir) + "Alunos já vinculados não são afetados."
   - Erro: mensagem com tom `danger` e "Tentar novamente"; carregamento/erro não exibem contagem de pedidos. Pedidos continuam vindo de `fetchJoinLinkStatus` e a análise reutiliza `ClassroomJoinRequestQueue`.

### Mapeamento v0.14 → contrato existente

| v0.14 (`ds.css`) | Contrato | Situação nesta fatia |
| --- | --- | --- |
| live / live-surface | `--theme-live(-surface)` → `--ds-live(-surface)` | adotado (aditivo) |
| success / success-surface | `--theme-success(-surface)` | adotado (aditivo) |
| info / info-surface | `--theme-info(-surface)` | adotado (aditivo) |
| warning-surface / danger-surface | `--theme-warning-surface`, `--theme-danger-surface` | adotado; texto pareado com `--theme-warning-text` / `--theme-danger-text` existentes |
| focus | `--theme-focus` → `--ds-focus` | adotado; usado só no CTA da Home |
| warning, danger, danger-fill, on-danger-fill | `--theme-warning`, `--theme-danger`, `--theme-danger-fill` | **não alterado** (valores globais atuais mantidos) |
| canvas, surface, raised, muted, control, inset, primary/secondary/tertiary, border(s), border-control | `--theme-canvas` … `--theme-border-control` | **pendente I1** — trocar globalmente afeta todas as superfícies |
| accent, accent-hover, accent-contrast, accent-text, selected-surface | `--theme-accent*`, `--theme-selected-surface` | **pendente I1** — o claro proposto (#075F60) é escuro; consumidores com texto escuro fixo sobre `--accent` ficariam ilegíveis (busca local: 8 regras em `app/globals.css`, `DraftReviewWorkspace`, `JourneyCreationWizard`, `JourneyManager` e `StudentActivitiesPanel` `.module.css`; lista não exaustiva). Na Home, o consumidor já foi corrigido para `--ds-accent-contrast` |
| shell, on-shell, on-shell-muted, focus-on-shell | — | pendente (navegação/shell, segunda fatia) |
| marco, on-marco, marco-ink, marco-mark | — | pendente (escuro sem `marco`/`on-marco` na fonte; não usado na Home) |
| Tipografia Bricolage/Inter/JetBrains Mono | `--font-family-display` novo; sans/mono existentes | fallback: não há arquivo de fonte licenciado no repositório e não foi baixado; Bricolage só aparece se instalada localmente |
| Escala 12/14/16/18/20/24/32/48 | `--font-size-*` | **não alterada** (escala global preservada) |

Contraste dos pares adotados (WCAG, calculado sobre os hex; coberto por `tests/classroom-home-ingress.test.ts`): claro — live 5,6:1 na própria superfície; success 5,1:1; info 7,1:1; warning-text e danger-text ≥ 7:1; foco 5,5:1 sobre `--theme-surface`. Escuro — live 7,1:1; success 7,4:1; info 8,1:1; warning-text 7,7:1; danger-text 8,2:1; foco 8,1:1. Todos ≥ 4,5:1 também sobre `--theme-surface` atual.

### Testes adicionados/alterados

- `frontend/tests/theme-preference.test.ts`: executa `THEME_BOOT_SCRIPT` com `document`/`localStorage`/`matchMedia` falsos — sem preferência + sistema claro/escuro/sem `matchMedia`, preferência explícita, valor inválido, storage bloqueado; `resolveTheme` sem `window` (SSR); `:root` claro no CSS.
- `frontend/tests/classroom-home-ingress.test.ts` (novo): estados do ingresso (ativo não recuperável, recuperável, recém-criado com/sem mesma vigência, sem convite, expirado, erro, carregamento), rótulos de pedidos, ausência de emissão/revelação/persistência, contraste dos pares C4.3 nos dois temas, consumo de `--ds-live`/`--ds-accent-contrast` na Home.
- `frontend/tests/classroom-join-link.test.ts`: asserção da mensagem antiga substituída pela nova regra.
- `frontend/e2e/classroom-home-responsive.spec.ts`: após reload, espera "O link continua válido para quem já o recebeu" e ausência de "gere outro/novo link".
- `frontend/e2e/theme-system-default.spec.ts` (novo): `colorScheme` light/dark/no-preference sem preferência salva; preferência salva vence o sistema.

### Evidência de execução

Claude Code implementou a fatia em modo restrito, sem shell. A revisão posterior no worktree executou typecheck e 678/678 testes do frontend com sucesso, inclusive após a padronização dos rótulos da Home. ESLint do conjunto original de arquivos alterados aprovado; E2E e inspeção visual ainda pendentes.

Comandos para o orquestrador (em `frontend/` deste worktree):

```sh
cd /home/wesscosta/Develop/ramuvi-v014-teach-home/frontend
npm run typecheck
npm test
npx eslint lib/theme-preference.ts lib/classroom-home-ingress.ts lib/student-preferences.ts app/layout.tsx components/teacher/ClassroomHome.tsx components/teacher/ClassroomHomeIngress.tsx tests/theme-preference.test.ts tests/classroom-home-ingress.test.ts tests/classroom-join-link.test.ts e2e/theme-system-default.spec.ts e2e/classroom-home-responsive.spec.ts
git -C .. diff --check
# E2E (stack isolada, flags equivalentes à produção):
npx playwright test e2e/theme-system-default.spec.ts e2e/classroom-home-responsive.spec.ts
```

### Pendências e decisões não tomadas

- **P7 (rótulo "aula")**: aplicado na Home e nas descrições do CTA; teste de nomenclatura atualizado conforme a decisão do produto. Rotas, contratos de API, estado de sessão e labels dos botões Arena preservados. Demais telas ainda precisam de revisão terminológica.
- Navegação adaptativa (abas ≥ 1024 px; 5 destinos no mobile; progresso privado em Alunos; histórico na Arena): **adiada** para a segunda fatia com testes; nenhuma rota/destino removido.
- Equipes e ranking público top 5: fora do escopo; nada alterado.
- Paleta base (canvas/surface/accent/shell) e fontes licenciadas: reconciliar no I1 antes de trocar globalmente; avaliar consumidores com cor fixa sobre `--accent`.
- `no-preference` do SO agora resolve para claro (antes escuro). Usuários com preferência salva não são afetados.
- O CTA "Criar convite" abre a gestão geral da turma (mesmo destino do antigo "Gerenciar convite"); levar direto à seção de convite é melhoria futura.
- Revisão visual desktop/mobile, temas claro/escuro, teclado e E2E Chromium/WebKit continuam pendentes.

## Verificação local (fatia 1)

- npm run typecheck: aprovado.
- npm test: 664/664 aprovados.
- ESLint dos componentes alterados e testes do piloto: sem erros ou avisos novos. ArenaApp já apresenta dois avisos preexistentes de setState em effect.
- git diff --check: aprovado.
- E2E de convite revisado (cenário de pedido pendente, análise, aprovação, QR e reload sem segredo persistido), ainda não executado no navegador. Não havia stack isolada da baseline 0.13.7 identificada nesta execução; stack existente 0.13.6 não foi alterada.
- Pendentes: revisão visual desktop/mobile, temas claro/escuro, navegação por teclado, E2E Chromium/WebKit com flags equivalentes à produção e integração das correções de ingresso.

## Gate e continuidade

PR independente em rascunho. Integrar após conciliar #202–#204, aprovar os fundamentos e avaliar a tela real em ambiente de homologação. Depois, aplicar o mesmo sistema visual aos demais fluxos Teach, Learn, Arena, Projetor e superfícies públicas em fatias. Não alterar a worktree existente feat/v014-learn-navigation.
