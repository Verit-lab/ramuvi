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
- Navegação adaptativa: entregue na fatia I2.1 (abaixo).
- Equipes e ranking público top 5: fora do escopo; nada alterado.
- Paleta base (canvas/surface/accent/shell) e fontes licenciadas: reconciliar no I1 antes de trocar globalmente; avaliar consumidores com cor fixa sobre `--accent`.
- `no-preference` do SO agora resolve para claro (antes escuro). Usuários com preferência salva não são afetados.
- O CTA "Criar convite" abre a gestão geral da turma (mesmo destino do antigo "Gerenciar convite"); levar direto à seção de convite é melhoria futura.
- Revisão visual desktop/mobile, temas claro/escuro, teclado e E2E Chromium/WebKit continuam pendentes.

## Fatia I2.1 — navegação adaptativa Teach

**Contrato**
- ≥ 1024 px: seis destinos atuais preservados; ordem Início, Jornadas, Atividades, Alunos, Ranking, Histórico. Cinco destinos desktop da Iteração 3 ainda dependem da consolidação de Progresso e Arena/Histórico.
- < 1024 px: barra inferior fixa com exatamente 5 destinos — Início, Jornadas, Atividades, Alunos (abas) + **Arena** (ação). Grid de colunas iguais, sem rolagem horizontal, todos visíveis em 320 px, alvos ≥ 44 px, `safe-area-inset-*`, foco visível, estado ativo com `aria-selected`.
- Arena chama o mesmo `setView("arena")` do CTA da Home: abre a view existente, não cria aba/rota nem inicia sessão; desabilitada em turma inativa (mesma regra do CTA).
- Ranking/Histórico: rotas (`aba=ranking`, `aba=historico`) e abas desktop mantidas. No mobile, atalhos contextuais: "Ranking da turma" em Alunos e "Histórico de atividades e XP" em Início (rótulos da função real; nenhum dado novo). Em deep link/reload, o destino pai (Alunos/Início) recebe `parent-active` e a view mostra "Voltar para Alunos/Início".

**Implementação**
- Árvore única (`ClassroomWorkspaceTabs`): as abas legadas recebem `classroom-section-tab-desktop-only` (display:none < 1024 px; fora da árvore de acessibilidade e do Tab). Ação Arena e atalhos contextuais existem no DOM, mas com `display:none` ≥ 1024 px. Sem nav duplicada, logo sem seletores ambíguos.
- CSS isolado no fim de `styles/mobile-reflow.css` (`@media (max-width: 1023.98px)`); removidas as regras antigas de rolagem horizontal (≤ 48rem). z-index 90 (< modais 200, < drawer Arena 10020). `.classroom-workspace` reserva `padding-bottom` = altura da barra + safe-area; o rodapé fixo do editor de atividade sobe acima da barra.
- Conteúdo das abas Início/Alunos/Ranking/Histórico envolvido em `.stack-lg` para receber o atalho; gutter preservado.

**Testes**
- E2E `classroom-home-responsive`: o teste "tabs only scroll horizontally" foi substituído pelo contrato da barra inferior (320–1023 px: 5 rótulos em ordem, sem overflow, alvos ≥ 44 px, rótulos não cortados, conteúdo não coberto, perfil e gutter mantidos, ordem de foco até Arena, Ranking via Alunos, Histórico via Início com reload/back, Arena abre a view) + teste desktop (1024/1440: 6 abas, sem affordances mobile, Ranking/Histórico clicáveis).
- Unitário `tests/teach-adaptive-nav.test.ts`: árvore única, mapa de pais, Arena só abre a view, breakpoint/z-index/sem pan-x.

**Riscos e limites**
- Ordem DOM e visual alinhada à Iteração 3 (Início, Jornadas, Atividades, Alunos, Arena no mobile).
- Totais de alunos e atividades não são apresentados como badges de pendência no mobile; contagens permanecem no conteúdo e nas abas desktop.
- Faixa 768–1023 px (tablet) passa a usar a barra inferior em vez das abas.
- Preservados: fluxo da Arena e do projetor, política de ranking, equipes, backend, contratos de auth, paleta base e dependências.
- Typecheck, 682/682 testes automatizados, lint (0 erros; 3 avisos preexistentes de efeitos em ArenaApp e StudentAccountAccess), diff check aprovados pelo supervisor. E2E e inspeção visual desta fatia pendentes. CI 4/4 do commit anterior 0b541ca (run 46857637581) não valida a nova fatia.

## Fatia I2.1 — revisão de marca C4.3 (02/12/2026)

O responsável esclareceu que Ramuvi Teach é uma assinatura única, não marca e rótulo separados. Conferido o ZIP original da Iteração 3: s-base.js, logo('teach', 'neg') e logo('learn', ...), geometria SYM/WORD/WORD_M/TEACH/LEARN. A assinatura agora é um SVG inline com geometria correspondente, nome acessível canônico BRAND[environment], extensão na mesma composição e losango em --theme-marco-mark (claro #A87A1E / escuro #E8B354). Componente único RamuviLockup: cabeçalho Teach, autenticação Teach/Learn e rail amplo da Arena; rail compacto usa símbolo oficial. Não foi alterada a worktree de navegação Learn, a PWA/favicon ou a landing. Cabeçalho ainda usa a paleta/shell legados; migração global, fontes, global nav no menu da conta e cinco destinos no desktop permanecem planejados. Nenhuma mudança de autorização, rota ou modelo de dados.

Revisão I2.1: cores de seleção/foco/ao vivo usam tokens semânticos; pais de ranking/histórico têm nomes acessíveis contextuais; ordem do DOM ajustada para seguir a Iteração 3. E2E de navegação/assinatura adicionado, ainda não executado nesta revisão.

Telemetria da execução Claude I2.1: 58 turnos; input_tokens 84, cache_creation_input_tokens 79.781, cache_read_input_tokens 2.411.935 acumulados, output_tokens 34.644 (thinking_tokens 11.002). Não somar cache lido como novos tokens nem inferir economia sem baseline equivalente. A alta quantidade de turnos e saída indica oportunidade de dividir as próximas tarefas e delimitar leituras. Supervisor revisou diretamente e aplicou as correções pontuais, sem reexecutar o agente para as mesmas mudanças.

## Verificação local (fatia 1)

- npm run typecheck: aprovado.
- npm test: 664/664 aprovados.
- ESLint dos componentes alterados e testes do piloto: sem erros ou avisos novos. ArenaApp já apresenta dois avisos preexistentes de setState em effect.
- git diff --check: aprovado.
- E2E de convite revisado (cenário de pedido pendente, análise, aprovação, QR e reload sem segredo persistido), ainda não executado no navegador. Não havia stack isolada da baseline 0.13.7 identificada nesta execução; stack existente 0.13.6 não foi alterada.
- Pendentes: revisão visual desktop/mobile, temas claro/escuro, navegação por teclado, E2E Chromium/WebKit com flags equivalentes à produção e integração das correções de ingresso.

## Gate e continuidade

PR independente em rascunho. Integrar após conciliar #202–#204, aprovar os fundamentos e avaliar a tela real em ambiente de homologação. Depois, aplicar o mesmo sistema visual aos demais fluxos Teach, Learn, Arena, Projetor e superfícies públicas em fatias. Não alterar a worktree existente feat/v014-learn-navigation.

## Reconciliação I1/I2 — 02/12/2026

Baseline #205 7893f7f + #206 2b16c33 (CI 4/4 do #206). Merge de branches no piloto, não na main. Seis conflitos: layout, ArenaApp, ArenaLiveChrome, theme-preference, theme.css, tokens.css. Preservados boot centralizado e suas regressões, assinatura única Teach/Learn, nav I2.1 e cores/escala/fontes/tokens do #206. Arena compacta reaproveita RamuviMark (geometria pequena oficial), sem duplicar símbolo. Fontes locais também em public-base.css; incluídos avisos e licenças OFL dos três projetos provenientes de google/fonts. Teste estático do boot alinhado ao script compartilhado; testes de comportamento preservados.

Verificação local: npm ci --offline (lockfile inalterado); typecheck, 694/694 testes, build Next de produção e lint dos arquivos de conflito (0 erros; 2 avisos preexistentes em ArenaApp), diff check. Primeira tentativa de build com symlink de node_modules falhou por resolução do Turbopack; corrigido com instalação isolada. CI anterior de cada PR não cobre combinação; E2E/visual e gate de merge ainda pendentes. Não integrar #206 separadamente enquanto a combinação está em revisão. Sem deploy, sem mudanças de domínio, flags ou worktree Learn existente.

### Continuidade — assinatura Learn autenticada

Fatia L1: StudyShell reutiliza RamuviLockup (Learn) no menu lateral, mantendo rota /learn, nome acessível, ocultação do menu, navegação e capacidades. Sem mudanças no mobileHeader, na worktree Learn paralela ou em contratos. Supervisor removeu override de ouro para preservar o par de cores de marca por tema. Claude Code (effort low, leitura direcionada, ferramentas de edição restritas): 10 turnos, 10 input_tokens, 24.942 cache_creation_input_tokens, 132.163 cache_read_input_tokens acumulados e 1.886 output_tokens (75 thinking). Tarefas diferentes não permitem inferir redução percentual de custo. Validação local: typecheck, 694/694 testes, lint sem erros (2 avisos preexistentes em StudyShell), diff check; encaixe visual ainda não homologado. Commit local separado, a ser integrado ao PR após o gate da combinação anterior; não cancelar a CI em curso apenas para esse ajuste.

## Correção da CI consolidada — 02/12/2026

Run 46867127529, head f1aded8: Backend e Frontend aprovados, dois jobs E2E reprovados. Seis cenários distintos, não apenas flakiness. Evidências: job 143415322072 (Chromium, cinco cenários) e 143415322493 (WebKit, um cenário).

| Causa | Correção |
| --- | --- |
| Quatro cenários de entrada/Arena ainda procuravam texto RAMUVI/Teach/Learn após a mudança para SVG | Locators por nome acessível e visibilidade da assinatura, com ramo explícito do símbolo compacto. Mantidas asserções de navegação, autenticação, reconexão e logout. |
| ProfileGap: 18.421875 > 18 em Chromium; reprodução em 1023 px revelou 36 px após limitar gutter, porque breadcrumb oculto deixava a última coluna vazia | Gutter máximo de 1rem abaixo de 1024 px e ações explicitamente na última coluna da grade. Tolerância original preservada, diagnóstico identifica largura/aba. |
| WebKit reportou pageerror RSC /learn/live e /learn/journeys na Biblioteca | prefetch={false} nos 13 links persistentes do StudyShell, preservando navegação explícita. Mitigação localizada do tráfego especulativo; não alterado o browserErrorGuard nem ampliadas exceções. |

Validação final em stack isolada local (PostgreSQL 17, backend 0.13.7 construído do worktree, Next production build, portas loopback): typecheck, 696/696 testes, build e diff check aprovados. Lint dos arquivos tocados sem erros, dois avisos preexistentes no StudyShell. Chromium 6/6 (cinco cenários da CI + desktop); WebKit 5/5 fluxos críticos e 3/3 repetições da Biblioteca, sem retries. Primeiro ensaio usou Classroom Hub habilitado; reteste crítico com flags da CI principal (Hub OFF, sharing/interactive OFF, live-device study ON). Biblioteca usa mocks de conta e capacidades; teste repetido também na configuração inicial. Não equivale à suíte integral da CI, nem comprova eliminação definitiva de flakiness. Nenhuma alteração de dependências, backend, regras de segurança ou flags de produção.

Claude Code tentou a tarefa com esforço baixo e escopo restrito, mas retornou limite de uso da conta antes de editar (0 tokens reportados). Diagnóstico, edição, reprodução e validação executados diretamente pelo supervisor. Commit a0652ca (assinatura Learn) incluído junto à correção. Gate: nova CI integral sobre o head publicado; não integrar à main/deploy antes de aprovação.

## I2.2 — cinco destinos em todas as larguras e estabilização da CI (02/12/2026)

Baseline d71cbe4, run 46887478033: 3/4 jobs aprovados; cenário isolado I1 WebKit reportou fechamento do WebSocket antes do handshake quando o teste retornava imediatamente da Arena. Não alterada a limpeza intencional do socket, nem a lista de erros ignorados. Arena expõe data-realtime-status derivado do estado existente; o cenário de ciclo de aula exige conexão online antes de retornar, nos dois momentos, preservando os checks de início, retomada, confirmação, histórico e presença. A navegação rápida não ganha bloqueio. Não há evidência de falha no domínio de aula; não declarar eliminação de toda instabilidade sem CI.

Navegação: quatro abas (Início, Jornadas, Atividades, Alunos) e ação Arena, no topo >=1024 px e na barra inferior abaixo disso. Ranking e Histórico de atividades/XP são destinos contextuais de Alunos e Início, respectivamente, em qualquer largura. Rotas antigas, retorno, deep links, estado ativo acessível e ausência de início automático preservados. O histórico de aulas da Arena permanece separado do histórico de XP; transferência deste último para a Arena não foi feita. Home: estado ao vivo usa superfície/borda semânticas, pedidos pendentes sinalizam atenção, reduced-motion não desloca CTA; mensagens de convite existentes já comunicam estado sem chip redundante.

Reaproveitamento: PR #207 (Home C4.3) com CI 4/4 contém trabalho sobreposto; incorporadas somente as melhorias compatíveis de superfície/atenção/reduced-motion, sem substituir homeIngressView. PR #209 (projetor reversível) também com CI 4/4, mas em base diferente; não integrado nesta fatia. PR #208 de equipes é proposta, não implementação. Skill architecture-evolution revisada; Claude Code acionado em escopo curto, mas limite de uso impediu execução (0 tokens), supervisor aplicou alterações.

Validação local: typecheck, 696/696 testes, build Next, lint dos arquivos tocados (0 erros; 17 avisos em componentes existentes), diff check. Stack sintética PostgreSQL/backend v0.13.7; flags Hub/Interactive/Sharing ON. Chromium: mobile e desktop 2/2. WebKit: mobile e desktop 2/2; ciclo de aula com conexão estabelecida 3/3 sem retries. Navegação verificada de 320 a 1440 px nos testes. CI integral e validação visual pelo responsável ainda pendentes. Atualização permitida apenas no preview protegido; produção/main não alteradas.

## I3.2 — Alunos: busca, situação da matrícula e XP (02/12/2026)

Baseline e9023e5. CI 46903033590: 3/4 jobs; contraste AAA do AO VIVO em Turmas (6,57:1 sobre branco), também detectado com menu e modal. Corrigido por token próprio de texto: claro #8f1d14, 8,92:1 sobre branco e 7,59:1 sobre live-surface; escuro #ff8b80, 7,14:1 sobre live-surface e 7,55:1 sobre superfície normal. Ponto e perigo mantidos independentes; thresholds preservados.

I3.2: helper puro de roster indexa alunos e soma eventos XP por turma, inclusive negativos, ignora matrícula órfã, preserva ordenação e campos de busca. Filtro acessível Todos/Ativos/Inativos com contagens reais, estado vazio específico e limpeza. XP acumulado não representa progresso curricular. Preservados fluxos de identidade, convite, matrícula, importação, LGPD e autorização. Sem backend/dependências/flags novas. Progresso curricular e evidência de competência continuam etapas distintas; não inferidos a partir de XP.

Claude Code: esforço low, 39 turnos, 12648 tokens de saída (1254 thinking), 39046 criação de cache e 572274 leitura cumulativa de cache; sem uso de web; 105,78s. Orçamento pretendido de 18 turnos excedido; próximo trabalho deve ser ainda mais estreito. Supervisor revisou architecture-evolution, diff, contratos e corrigiu teste estático do rótulo XP acumulado. Não afirmar ganho de tokens sem comparação controlada.

Validação local: 707/707 testes, typecheck, lint escopado sem erros/avisos, build. E2E v011-teacher-polish: 6/6 Chromium/WebKit; 16/16 verificações geométricas do filtro (320/390/768/1440, claro/escuro, 44px, sem overflow). Varredura WCAG light: login/Turmas/menu/modal/Home/Alunos/Atividades/Jornadas/gerenciamento/Biblioteca/Configurações sem violações bloqueantes reportadas; revisão manual de contraste permanece necessária. Suite não concluída: timeout do seletor Continuar Arena com Hub ON, ao contrário da CI principal (Hub OFF). Não modificados os gates nem declarada aprovação integral. CI completa necessária. Preview permanece 39a2a0e e produção 9135133; nenhuma implantação nesta etapa.

## D17 e I3.3a — catálogo de atividades (02/12/2026)

Integração fast-forward de 9a7f8fe a b5ff1e3 (PR #211, 76 arquivos), sem conflitos. Decisão de produto documentada em D17_ARENA_SESSAO.md: Arena módulo, Sessão instância, aula conceito pedagógico. Preservados contratos e identificadores técnicos. Figma e mensagens legadas de backend não revisados nesta fatia.

I3.3a: busca título/tópico/plataforma, filtro Todos/Internas/Externas, limpeza, contador de resultados e estado vazio distinto. Removida métrica estática Integração/Arena. Índice de registros de entrega por atividade e aluno preserva o critério existente, não representa conclusão curricular. Editor, importação JSON, cópia, entregas, XP e uso na Arena preservados. Sem backend/dependências novos.

Claude Code low com limite efetivo de 16 turnos: 13 turnos, 4366 tokens de saída (281 thinking), 24257 criação de cache, 189747 leitura cumulativa de cache. Supervisor revisou o diff, acrescentou reset explícito, foco, controles de 44px e testes. Typecheck, 707/707 testes, lint escopado, build, diff check; activities-workspace Chromium/WebKit 2/2, incluindo importação, editor, filtros e geometria 320/390/768/1440. Não implica homologação integral de D17, nem ganho de desempenho medido. Próxima fatia: catálogo e navegação de Jornadas; preservar liberação, criação e vínculo com Biblioteca. CI integral necessária. Sem merge main ou deploy nesta etapa.

## I3.3b — Jornadas: catálogo, edição e recuperação (02/12/2026)

Baseline 79f6763. Catálogo com busca título/descrição, filtro Todos/Rascunhos/Publicadas/Arquivadas, contagem, limpeza, estados carregando/vazio/sem resultados/erro e tentativa explícita. Seleção acessível e rascunho preservado ao filtrar; key por turma reinicializa editor ao trocar de turma. Contratos existentes de criação, publicação, arquivamento, Biblioteca, proteção de cópia, offline, resgate e liberação não alterados. Tokens semânticos, foco e controles >=44px; geometria verificada 320/390/768/1440.

Diagnóstico: fluxo WebKit de criação/back/reload reportou access control checks em integrações (2/3 repetições falharam antes da correção). OverviewView evita iniciar consulta após desmontagem durante import dinâmico; teste autentica e abre deep link diretamente, sem navegação intermediária redundante. Sem relaxamento do guard, alteração de CORS ou autenticação. Simulação 503 revelou que notify instável disparava novamente o efeito de carregamento; estabilizado com useCallback, sem alterar contrato de toast. Teste de falha controla somente a lista da turma sintética até retry; exceção de console específica do 503 intencional, restrita ao cenário.

Claude Code low: catálogo 8 turnos/4446 tokens de saída (159 thinking); correção 17 turnos/5201 tokens (637 thinking), excedeu orçamento pretendido de 10 apesar do argumento max-turns; investigar telemetria/limite, não inferir economia equivalente. Supervisor revisou skill architecture-evolution, diffs, corrigiu duplicidade de reset, isolamento por turma, estabilidade do callback e fixture de falha, ampliou testes.

Validação final local: typecheck, 707/707 testes, build, lint escopado 0 erros/7 avisos antes da estabilização do callback; E2E final 6/6 (edição publicada com original da Biblioteca preservado, filtros, recuperação 503, histórico; liberação docente 0/1/null persistida na API); repetição WebKit 3/3; Biblioteca e Markdown 4/4. Total final 13/13 execuções direcionadas sem retries. Teste integral de projeção do aluno e preservação do progresso na liberação gradual depende da stack CI com opt-in de estudo; não executado nesta stack local, preparação bloqueada na rodada anterior. CI integral pendente. Sem deploy, merge main ou alterações de produção.

## I4a — Learn: Home orientada à continuidade e catálogo coerente (02/12/2026)

Baseline 0a9fdb1. Notion Rodada02 consultada: localizar posição, retomar estudos, acessar materiais, atividades e sessão; progresso curricular separado de XP/evidência/conquistas; D17 Arena/Sessão prevalece. I4 decomposto em I4a Home/catálogo, I4b percurso/leitor, I4c Biblioteca/split/offline, sujeitos a contratos e homologação visual; não redesenhar navegação aprovada sem evidência.

Achado: filtro de catálogo classificava como não iniciada a Jornada cujo started=true e percent=0, em desacordo com Home. Helper puro journeyStudyStatus resolve a regra única (DONE >=100, ACTIVE started ou percent>0, NEW caso contrário); ordem de retomada definida pelo backend preservada. Hero prioriza em andamento, depois nova, nunca concluída. Mostra turma, título e próximo conteúdo informado pela API. Sem currentContentId, CTA Ver jornada em vez de prometer conteúdo liberado. Sessões ativas permanecem antes da retomada; atalhos genéricos depois. Até três cards secundários, rotulados por estado. Títulos de Home distinguem retomada/início/estado neutro; preservadas mensagens de acesso bloqueado, ausência de matrícula, falha, vazio e conclusão. Catálogo usa mesma classificação, agrupa em uma passagem Map mantendo ordem, limpa filtros e diferencia zero correspondências de zero Jornadas disponíveis. Tokens semânticos, foco e quebra de título; sem novos endpoints, dependências, autorização, flags, OIDC, resgate, cache acadêmico, offline, rotas ou mudanças de backend. Não presumir incremento de desempenho mensurado.

Claude Code low: 18 turnos (orçamento pretendido 12), 8740 tokens de saída (631 thinking), 36305 criação de cache, 272381 leitura cumulativa, 71,36s. Supervisor consultou architecture-evolution, revisou diff, ajustou títulos/CTA, tokens, prefetch, estados de erro e asserções estáticas legadas; acrescentou teste puro e cenários de navegação. Limite max-turns não observado na telemetria; registrar desvio sem afirmar economia não medida.

Validação local: typecheck, 708/708 testes, build Next, diff check, lint escopado 0 erros/1 aviso preexistente de dependência redeem. E2E com API simulada: 8/8 direcionados; regressão ampliada 66/66 Chromium/WebKit (inclui os oito cenários; não somar), ingresso e identidade/isolamento, flags, erro e retry, navegação, progressbar e responsividade. Novo cenário verifica 320/390/768/1440; suíte também cobre 430/1920 em conta. Não equivale a teste OIDC real, dispositivo físico, fluxo de liberação integral com backend ou homologação visual/Figma. CI integral necessária. I4b e I4c permanecem pendentes; nenhuma alteração de produção ou implantação nesta etapa.

## Rodada de homologação H06 — identidade visual da turma (02/12/2026)

Feedback do usuário após publicação 2e0052b: recuperar degradê e grafismo sutil conforme as preferências da turma; a borda esquerda rígida prejudicou a composição. Comparação com 9135133 confirma remoção do watermark durante I2; degradê e faixa de 4px permaneceram. Restaurado grafismo decorativo ligado ao classroomThemePresentation (sem novo modelo), inclinação -12 graus, opacidade 10%, cor resolvida pelo tema efetivo da aplicação, posição responsiva e aria-hidden/pointer-events none. Gradiente de 18% a 6% e transparente; contorno contínuo de 1px e raio existente substituem a faixa rígida. Preservadas ações, estados, nomenclatura D17 e tokens semânticos live; nenhuma alteração de contrato/backend.

Claude Code low: 9 turnos (6 pretendidos), 3002 tokens de saída (316 thinking), 29,2s. Supervisor corrigiu a dependência indevida do esquema do SO e o token de fonte, simplificou a faixa e reforçou gradiente. Validação: typecheck, 708/708 testes, build, diff check, E2E H06 2/2 Chromium/WebKit com turma sintética turquesa/DB, 16 combinações de tema/largura (320/390/768/1440), sem overflow, contorno contínuo e ações visíveis. Não implica homologação visual pelo usuário ou aprovação integral de contraste.

H01: GET interno de código fictício retorna 404, HTTPS sem Basic Auth retorna 401; cliente de ingresso usa credentials omit deliberadamente. Hipótese de incompatibilidade do gate HTTP da homologação requer confirmação no navegador; não alterar isolamento nem expor ambiente. H02: preparação da Arena/estado vazio/duração efetiva; H03: ancoragem do menu; H04: assinatura SVG no join; H05: revalidação e publicação. Esses itens continuam pendentes, separados desta correção visual. Sem deploy ou merge main.

### H06.1 — refinamento do grafismo após feedback visual
O usuário observou que o símbolo da versão anterior tinha inclinação e posição mais favoráveis. A comparação com 9135133 confirmou ancoragem positiva no topo/direita e tamanho menor; H06 tinha deslocamento negativo, centralização vertical e tamanho até 11rem. Ajustado para topo interno, margem direita positiva de 1,25 a 4rem, inclinação -4 graus, tamanho de 4 a 7,5rem (4rem mobile), opacidade de 10% preservada. Não alterar contorno, gradiente, semântica, personalização ou ações. E2E H06 agora usa glyph de código (</>) e valida ângulo e caixa transformada contida no card com inset mínimo de 8px, além dos contratos anteriores. Chromium e WebKit 2/2, 16 combinações; typecheck, build com flag de transporte da prévia desligada, 715 testes na árvore local que também contém os 7 testes H01 ainda não integrados. Não implica ausência de oclusão por outros componentes nem aprovação estética. Correção visual independente, sem implantação.

### H06.2 — dimensão e posição do grafismo
Ajuste solicitado pelo usuário: preservar maior presença visual, elevar o símbolo e manter rotação leve. Tamanho responsivo 5–9rem, 4,5rem até 640px, topo space-3, margem direita positiva 1,5–3rem e rotação -4 graus. Opacidade e gradiente preservados. E2E H06 2/2 Chromium/WebKit (16 combinações), com verificação de tamanho, contenção, inclinação e ações; typecheck e build aprovados. Testes locais 715/715 incluem 7 testes H01 ainda não integrados; transporte experimental excluído da revisão de homologação e build limpo a partir do commit.

### H06.3 + H02–H04 — correções da homologação (02/12/2026)
Baseline 35f7eee. H06: limite explícito de 120px (topo space-3, rotação -4 graus, opacidade 10%, mobile e gradiente preservados). H02: preparação em coluna central de até 960px, padding responsivo; ajuda em details fechado inicialmente; rótulos associados; estado sem alunos ativos, ação real para aba Alunos, motivo de botão desabilitado e ausência de controles de presença vazios. Preservados os fluxos de presença, atividade e início. Backend SessionService.MAX_LIVE_DURATION é global 4h e não possui configuração por turma: não anunciar opção inexistente; eventual mudança requer contrato próprio e migração/expiração. H03: ancoragem escopada ao menu do professor no Teach, largura contida e descrições redundantes removidas; não alterado menu genérico nem chrome da Arena ativa. H04: assinatura RamuviLockup SVG oficial no /join, sem substituir o fluxo de ingresso.
Claude Code low: 23 turnos (10 pretendidos), 8198 tokens de saída (575 thinking), 31902 criação e 204932 leitura cumulativa de cache, 66,19s; orçamento excedido. Supervisor verificou architecture-evolution, corrigiu estado vazio para alunos ativos, dimensão/indicador da ajuda, contraste/foco e escopo da ancoragem. Teste inicialmente usava CTA oculto com Hub ON; passou a usar navegação Arena comum. Overflow real 108px WebKit/320px no form-grid corrigido limitando largura do controle e simplificando rótulo Modo livre (explicação preservada). Não ocultado overflow da página.
Validação final: typecheck, build, 715/715 testes na árvore local (708 da branch + 7 H01 ainda não integrados); lint escopado 0 erros/25 avisos nos componentes legados, sem auditoria integral. E2E 8/8 Chromium/WebKit com backend QA: turma vazia, ajuda, navegação Alunos, geometria menu, Escape/foco, presença individual/limpar/todos, limite 120px e grafismo em 16 combinações, SVG /join. Não testada criação efetiva de sessão nesta fatia nem homologação visual integral. CI baseline 35f7eee 3/4, backend voltou a passar, critical flows Chromium falhou; investigar sem mascarar. H01 transporte experimental continua local, ainda não validado de ponta a ponta, excluído deste commit; vhost da VPS permanece intacto. Sem implantação ou merge main.

## Homologação H01–H04 — consolidação (02/12/2026)

Capturas do usuário: ingresso /join com 401, preparação de sessão vazia, alinhamento do menu e nomenclatura antiga na Home. Reaproveitado d0a8510 (H02/H03/H04 e grafismo) e transporte de prévia já preparado no worktree. D17 permanece: ARENA, Abrir Arena, Retomar sessão; Iniciar sessão só no formulário de criação. Não há ocorrências de Iniciar Arena/aula ao vivo/sessão ao vivo nos componentes e libs atuais. Captura legada não prova cache: conferir revisão e recarregar sem apagar dados acadêmicos. Duração da sessão continua limitada a quatro horas no backend (MAX_LIVE_DURATION); configuração por turma requer mudança de domínio separada, não simular campo já disponível.

H01: API interna GET /api/join/000000 retorna 404; HTTPS sem Basic Auth retorna 401. Fetch anônimo usa omit; flag de build exclusiva da prévia resolve para prefixo restrito /api/preview-anonymous/(join|learn|projector)/ com same-origin. Nginx conserva Basic Auth, retira Cookie e Authorization antes de encaminhar e oculta Set-Cookie; tokens explícitos, método, corpo e query preservados. Produção mantém omit e rotas originais. Sem alteração de autenticação, autorização, CORS, CSRF ou esquema do backend. Typecheck, 715/715 testes; fixture Nginx isolada com autenticação fictícia confirmou 401 sem Basic Auth, 404 em prefixo não permitido, isolamento de cookies/Authorization e encaminhamento correto de join/learn/projector. Teste de ingresso com código real pela URL pública continua gate; não presumir autenticação validada pelo teste sintético. Infra versionada separadamente em ops/v014-preview.

## Signature e perfil compacto — refinamento da homologação (02/12/2026)
Baseline fcf0dba. Proposta D aprovada pelo usuário a partir de referência de card horizontal com curvas e ações circulares. Skill architecture-evolution A2/L1. Claude Code low: 13 turnos (pretendidos 8), 6478 tokens de saída (471 thinking), 38950 criação de cache, 207585 leitura cumulativa, 54,58s. Supervisor refinou o campo de cor para aproximar a referência, preservou rodapé neutro e token de sessão, evitou clipping e garantiu ancoragem/independência das ações. Usadas as oito cores e os símbolos existentes, sem inventar foto de perfil, novo dado ou atalho não suportado. Teach principal somente; Arena imersiva inalterada. Alteração deliberada do contrato visual de cinco cards/linha para até três e do menu lateral para popover abaixo do avatar; E2E agora verifica geometria, alinhamento, navegação, foco restaurado e ação subjacente clicável após fechar, sem eliminar a cobertura de workflow. Typecheck, 717/717 testes, build, lint escopado 0 erros/2 avisos preexistentes em ArenaApp. E2E classroom-overview-mvp 10/10 Chromium/WebKit com backend QA: 390/768/1024/1440/1920/2560 claro/escuro, 320/375/390/430 mobile, busca/filtros, abertura, menu e criação. Teste numérico de contraste AAA da tinta Signature nas oito cores em estados ativo/inativo contra composição de fundo mais clara; não equivale a auditoria AAA integral. CI e homologação visual pelo usuário pendentes. Sem merge main, deploy ou mudança de API/dados.

## Signature v2 — correção de fidelidade visual (02/12/2026)
Baseline ede94ae, CI 4/4 verde. Usuário rejeitou a primeira composição Signature por não corresponder à proposta D. Implementação direta autorizada, sem nova execução Claude. Recomposto o JSX e CSS da superfície, removidas regras móveis legadas conflitantes; preservados API, dados, handlers, menu, perfil e paleta. Aprovação anterior da proposta D é referência de desenho, não homologação automática da versão implementada. Capítulo de Design System atualizado. Testes: 717/717, TypeScript, build, ESLint escopado sem erros/avisos; 10/10 E2E Chromium/WebKit em duas rodadas, última com nome extenso. Geometria de 320 a 2560px, claro/escuro, fundo contínuo, cobertura SVG, CTA 56px, organização mobile, seleção/ações e perfil preservados; contraste calculado AAA para as oito cores no ponto mais claro, não auditoria AAA integral. Capturas reais de card desktop e mobile revisadas pelo supervisor (fixtures QA). Uma tentativa de criar fixture adicional foi bloqueada pela ferramenta; utilizada suíte existente. Sem mudança backend/migração; CI nova e aceite visual do usuário independentes.

## Signature — refinamento final e categoria visual (02/12/2026)
Baseline f067fab. Solicitação explícita de aplicação das correções e seleção de categoria na criação. Implementação direta, A2/L1, skill architecture-evolution consultada. Removido menu redundante e sua lógica de toggle/efeitos; edição, arquivamento, reativação e exclusão centralizados em Gerenciar turma, inclusive inativas. Removida faixa permanente; CTA 60px; metadados e estado textual da sessão com contraste próprio na superfície Signature, sem cápsula. Mantidos acessibilidade, grafismo, dados, perfil e navegação. Categoria visual usa presets unívocos para os oito themeIcon existentes, default project para novas turmas, prévia e persistência na API de criação; nenhum novo campo, endpoint, esquema ou alteração de turmas existentes. Sem categoria acadêmica persistida, nem novos ícones de áreas; estes exigem avaliação separada do contrato. Typecheck, 718/718 testes, build, lint escopado 0 erros/2 avisos preexistentes no ArenaApp. E2E Chromium/WebKit classroom-overview-mvp e classroom-settings-navigation 18/18 com backend QA: 320–2560, claro/escuro, abertura de turmas ativas/inativas, acesso às ações de gestão, edição, confirmação de exclusão e cancelamento, criação com categoria database e verificação do ícone persistido e exibido. Testes de contrato visual atualizados para refletir remoção deliberada de menu/faixa e CTA 60px; contraste calculado de título AAA e metadados/status AA nas oito cores, não auditoria integral. CI do baseline 3/4 concluídos com sucesso, critical flows em execução na consulta; CI desta revisão e homologação visual pendentes. Sem deploy, merge main ou mudanças backend.

## Criação de turma e Ramuvi Symbols — UX01–UX07 (02/12/2026)
Baseline 1dcb607. A2 autorizada pelo usuário, implementação direta; ADR-0041 continua válido, catálogo ampliado sem nova entidade. Signature extraído para ClassroomSignature, usado no dashboard e preview; SVG decorativo com IDs semânticos também em Home e Gerenciar turma. Catálogo 16 IDs, exportações individuais editáveis e documentação de marca. V87 altera apenas check constraint; testes fresh PostgreSQL e atualização do QA v86 para v87 aprovados. Não modificar V17. Novas turmas UI usam project por padrão; API mantém code. Sem nova dependência, fonte, persistência da área ou alteração de dados existentes. Fluxo de criação single-step, foco nome, guard síncrono, fechamento bloqueado durante envio, retry da leitura sem repetir POST confirmado, alerta para resultado incerto. Home reaproveita links contextuais de alunos/atividades quando vazios; não acrescentado novo painel de onboarding ou contagem de jornadas sem dados. Padrões modal documentados, revisão ampla de outros modais fica fora da fatia.
Evidências: TypeScript, 720/720 unitários, build Next, Maven ClassroomAppearanceIT 3/3, lint escopado 0 erros/1 aviso preexistente em ClassroomManagementPage, E2E overview/settings 18/18, H06 2/2. Recuperação inicialmente teve falha no harness (503 intencional reportado no console Chromium e interceptação não aplicada WebKit); fixture final injeta erro de refresh no fetch, encaminha POST real, confirma uma única escrita e leitura recuperada, sem ampliar allowlist. Rodada final criação/recovery 4/4 ambos navegadores após rodapé sticky; 22 cenários distintos aprovados no conjunto (18+2 H06+2 recovery). Capturas reais desktop/mobile revisadas; avaliação visual do usuário e CI integral pendentes. Não executar downgrade da constraint após gravar novos IDs; rollback coordenado de app e banco deve considerar compatibilidade e preservar os novos dados. Nenhum deploy, merge main ou alteração de dados em homologação/produção. Gate de auditoria dos demais modais continua pendente.

### Gate de publicação de Ramuvi Symbols (02/12/2026)
CI 46994224726 em 2a042b9: frontend aprovado; backend 373 testes de integração, 1 falha no inventário explícito de migrações (faltava V87), 1 skipped; E2E dependentes não executados. Corrigido apenas o inventário esperado, preservando containsExactly. SecurityAndMigrationIT 6/6 e ClassroomAppearanceIT 3/3 aprovados localmente. Nova CI necessária; publicação apenas em homologação, com backup pré-migração e sem restauração automática destrutiva do banco.

## Configurações gerais CFG01–CFG07 (02/12/2026)
Baseline 6980443 (V87), A2/L1, architecture-evolution consultada. Usuário optou por documento único, não abas que ocultam seções. Implementação direta, CSS escopado em general-settings.css; SettingsWorkspace mantém scrollspy, navegação compartilhada com Gerenciar turma e seis seções montadas. Limite 68rem removido efetivamente só para essas seções; seletor de inatividade limitado a 34rem. Aparência corrige padrão Sistema e adiciona roving focus por teclado. Integrações compactas mantêm handlers OAuth/gerenciamento/desconexão e diferenciam consulta, erro, incompleta, conectada, planejada. Snapshot e validação preservam dados e operações, esclarecem alcance e tornam input de arquivo focável; demo é opt-in por NODE_ENV de desenvolvimento, não novo controle de autorização. HealthController existente fornece prontidão real; botão consulta novamente, timeout 10s, cancelamento de requisições e ausência de status inventado. 15 SVGs Interface e exportações editáveis, sem dependências. Nenhuma mudança no backend, esquema ou API. Sem novos indicadores WebSocket ou logos oficiais não disponíveis.
Evidências finais: TypeScript, 721/721 unitários, build, lint escopado 0 erros/1 aviso react-hooks/set-state-in-effect em SystemReadiness (início da consulta assíncrona). E2E configurações 8/8 Chromium/WebKit na revisão final; 24 combinações de viewport/tema entre navegadores para seis painéis alinhados, scrollspy, seleção de tema por teclado, prontidão real, falha simulada e recuperação, edição/risco de turma preservados. Primeira rodada revelou overflow 31px em WebKit 320px no seletor de inatividade, corrigido separando indicação de padrão da opção e limitando largura. Capturas desktop/mobile revisadas. CI baseline: 3/4 jobs aprovados e critical flows reprovado (46996237460); causa não confirmada nesta fatia. CI integral nova e aceite visual pendentes. Sem migração; homologação independente da produção.

## Mobile Experience — MOB01–MOB06 (02/12/2026)
Baseline e5b03e2. Solicitação explícita após capturas de iPhone: menu do perfil coberto e cards aninhados, baixa densidade em Turmas e Home. A2/L1; architecture-evolution consultada. Implementação direta, frontend apenas. Correção de stacking no contextual-topbar com token z-dropdown e posicionamento relativo no mobile, sem Portal ou z-index arbitrário; Menu mantém âncora e handlers. SVGs Interface para configurações/sair/ordenar. Workspace mobile sem borda/fundo externo; até 640px um único gutter de 16px, hero integrado, título proporcional, resumo/ingresso/integrações em linhas, painel de sessão preservado com superfície neutra e indicador live. Overview compacto com métricas 2x2 agrupadas, busca/ordenação em mesma linha, filtros e Signature mantidos, textos e plural corrigidos. Select nativo transparente limitado à área de toque; WebKit exigiu clipping local do controle, não da página. Navegação inferior 56px + safe area, cinco destinos e rotas preservados. Integração não verificada recebe estado explícito. Sem alteração backend/schema/auth/contratos.
Validação: 721/721 unitários, TypeScript, build Next, lint escopado 0 erros/2 avisos preexistentes em ArenaApp. E2E final 8/8 Chromium e WebKit (MOB, H06 e navegação cinco destinos), 320–1440, claro/escuro, hit-test de cada ação do perfil, Escape/foco e clique em Configurações, margem 16px, filtros, ordenação e acesso aos cards, navegação Início/Jornadas/Atividades/Alunos e Arena até 1023px. Capturas de execução revisadas; diagnóstico corrigiu overflow do select WebKit e margem duplicada. QA atual tem Hub habilitado; tentativa de reiniciá-lo com Hub desativado foi bloqueada pela ferramenta; cenário legado de sessão ativa ainda requer verificação específica. Não alegar homologação em iPhone físico, cobertura de todos os editores nem auditoria integral MOB07/MOB08. CI baseline 3/4 (critical flows falhou), nova CI pendente. Sem deploy nesta rodada; homologação permanece e5b03e2.

## Estabilização S01 — contrato estrutural da candidata v0.14.0 (03/12/2026)
Baseline 8d059f0; CI 47015058039 3/4, job 143946258371 falhou antes do E2E: "V87__expand_classroom_symbols.sql exige nova decisão". V87 já aplicada em homologação; não alterar, não relaxar pin histórico e não publicar como 0.13.7. ADR-0079 determina versão do produto alinhada aos artefatos e linhagem explícita. Metadados POM/package/lock 0.14.0, contrato próprio registra V87, exige conteúdo SQL exato e V87 única, executa cadeia histórica até v0.13.7, rejeita migrações superiores à cabeça. Herdeira só registrada e exata; política de expiração de 4h preservada. Template NO-GO herda gates anteriores; release-gate operacional continua explicitamente bloqueado para 0.14.0 até homologação/recuperação. Não é release estável, não há tag, merge ou deploy. Nenhuma mudança nas migrations, flags, API ou dados.
Claude Code low: 11 turnos (limite pretendido 10, error_max_turns), 8.804 tokens saída (720 thinking), 43.031 criação de cache, 352.008 leitura cumulativa, 67,039s. Entregou parcialmente linhagem, readiness, contratos anteriores e template; supervisor completou contrato novo, metadata, CI, testes e bloqueio explícito do gate, revisou diff. Validação local: 103/103 testes de scripts/release (incluindo alteração destrutiva, V87 duplicada e V88 inesperada em cópia isolada), 722/722 frontend, typecheck, metadata, contrato histórico, bash syntax e diff check aprovados. CI oficial no novo SHA pendente. I4b.4 será validado separadamente; V87 de equipes no PR #210 precisa ser reconciliada como próxima versão após aprovação, sem tocar na V87 aplicada.

## Revisão de arquitetura da informação do Teach (04/12/2026)

Base df723d54, feedback de uso físico e aprovação expressa do planejamento. Substitui a decisão anterior de cinco destinos da turma: três abas Início/Jornadas/Atividades e ação Arena, total quatro, sem barra inferior. Turmas/Biblioteca em uma única linha do header com marca/perfil, ícones identificados no mobile, sem contêiner visual pesado; preserva seletor desktop. Home mantém Arena, pedidos de ingresso e resumo de alunos; ranking acessível diretamente, com resumo de XP recolhido por padrão quando há XP diferente de zero. Não confundir XP com progresso curricular. Lista/edição de alunos e Histórico de atividades e XP (inclusive filtros e reversão) integram Gerenciar turma, reutilizando componentes e seções existentes, carregados separadamente sob demanda. Configurações mantêm documento único. Histórico de sessões existente no hub preservado quando habilitado, evitando perda de acesso; não movido nesta revisão. Links aba=alunos/historico antigos canonicalizam para tela=gerenciar-turma, ranking permanece na Home; Back/Forward e reload preservados. Sem API, schema, dependências ou flags novas.

Validação: 731 unitários, TypeScript, lint escopado 0 erros/3 avisos, build Docker e 12/12 cenários Chromium/WebKit mock em 320–1920 px. Cobertura de geometria do header, quatro destinos, temas, Home e hub, regressão Arena, gestão, deep links, reload, Back/Forward e Biblioteca. Suítes legadas que acessam Alunos foram atualizadas para o novo caminho. R-07 integração de ingresso não executou os cenários por ECONNREFUSED 127.0.0.1:8080 no setup (2 falhas de setup, 4 não executados); não alegar aprovação de mutações reais, CI integral, auditoria WCAG ou aceite físico. Execução direta, sem Claude; repositório e decisões da conversa consultados, Notion/Figma não reconsultados. Promoção exclusivamente frontend de homologação com backend/banco anteriores preservados; integrar branch à candidata #205 após aceite.
