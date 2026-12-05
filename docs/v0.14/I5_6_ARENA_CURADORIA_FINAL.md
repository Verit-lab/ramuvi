# I5.6 — Curadoria final da navegação da Arena

Data: 04/12/2026. Base: 3aec7355 (`integration/v014-teams-consolidation`). Autorização explícita do responsável para a curadoria proposta em I5_ARENA_CURADORIA. Alteração somente de frontend e documentação; sem backend, SQL, flags, dependências, rotas, contratos HTTP/WS, main ou VPS. Lousa e landing fora do escopo.

## Resultado

Menu primário passa de 11 para exatamente 7 entradas (registry `frontend/components/arena/live/arena-navigation.ts`, `ARENA_NAV_GROUPS`):

| Grupo | Entradas (flag Teams OFF → ON) |
|---|---|
| CONDUÇÃO | Presença e acesso · Sorteio · Organizar turma → Equipes |
| INTERAÇÕES | Quiz (cobre Verificação de aprendizagem) · Enquete · Nuvem de Palavras |
| ACOMPANHAMENTO | Ranking → Placar |

Bloco secundário (`ARENA_NAV_SECONDARY`), no mesmo painel/rail, depois do primário e antes de Gerenciamento:

- FERRAMENTAS, sempre visível: Timer e Pontuação rápida (drawers sobre a dinâmica atual, não alteram `activeDynamic`) e Buzzer (mesma ação de antes: abre a tela do Buzzer na área principal).
- LEGADO: botão "Dinâmicas legadas" (`aria-expanded`/`aria-controls`) revela Boss Battle no próprio lugar, sem menu ou modal aninhado.

Conteúdo (material, roteiro), evidências, código/QR, projetor, voltar à turma, duração, configurações, sair e encerramento permanecem onde estavam.

## Decisões

1. Registry como única fonte: `ARENA_NAV_PRIMARY_ENTRIES`, `ARENA_NAV_SECONDARY_ENTRIES` e `ARENA_NAV_ENTRIES` (união). Rótulos Equipes/Placar migraram do componente para `teamsLabel` no registry (`arenaNavEntryLabel`). O nome da dinâmica atual (`arenaCurrentDynamicLabel`) busca nos dois níveis, então Buzzer e Boss Battle continuam identificados no seletor mobile e na descrição acessível.
2. Boss Battle nunca fica escondido em uso: `arenaNavSectionPinned` mantém o legado aberto, com o botão de recolher indisponível e ainda focável, quando Boss é a dinâmica atual ou está em andamento (`bossPhase` = EM ANDAMENTO, HP > 0), mesmo com outra dinâmica em tela. O mesmo vale para Buzzer aberto, informado por `inProgressDynamics` em `ArenaView`. Na revisão independente, o botão foi mantido no DOM com aria-disabled e bloqueio da ação, evitando perder foco quando o estado é atualizado.
3. Botão com `aria-expanded` em vez de `<details>`: herda as regras existentes de `.arena-cockpit-nav-group > button` (alvo de 2.75rem no sheet, foco, ativo, rail compacto) sem CSS novo e sem ícone novo (usa `expand`/`collapse` do `InterfaceSymbol`).
4. Buzzer não promete funcionamento simultâneo ao Quiz: continua sendo uma dinâmica de tela própria; a dica (`title`) diz "Abre o Buzzer na área principal". Nome acessível inalterado ("Buzzer") para preservar seletores.
5. Seções secundárias usam `data-nav-tier="secondary"`/`data-nav-section`, não `data-nav-group`: os quatro grupos da opção D (conduct, interactions, content, followup) e seus testes ficam intactos.
6. Nenhuma lógica, rota, estado, realtime, XP, histórico, roteiro ou projeção de Boss/Buzzer/Timer/Pontuação foi alterado. Um passo de roteiro que abre Boss continua chamando `selectDynamic`, e o legado aparece fixado como atual.

## Testes alterados ou adicionados (não executados por este agente)

- `tests/arena-navigation.test.ts`: 7 primários e ordem; secundários e disclosure; alcançabilidade única da união; níveis disjuntos; ferramenta sobre dinâmica (inclusive Timer sobre Boss); Quiz/learning-check; ON/OFF; rótulo atual nos dois níveis; regras de fixação do legado.
- `tests/session-navigation.test.ts`: o teste "Boss Battle belongs to the primary" passou a verificar que Boss está no legado, que o workspace/dano manual persistem e que `ArenaView` informa rodadas em andamento.
- `tests/arena-polish.test.ts`: o bloco secundário vem do registry e reutiliza `renderEntry`; rótulos Teams fora do componente. As asserções de rótulos e ids existentes foram mantidas.
- `e2e/arena-shell.spec.ts`: `selectArenaNavigation` e a matriz das sete dinâmicas abrem "Dinâmicas legadas" quando Boss está recolhido (verificando `aria-expanded`). A cobertura de Boss/Buzzer/Timer/XP foi preservada.
- `e2e/teach-mobile-top-nav.spec.ts` (mocks): 7 primários e secundários em 320/390/768 nos dois temas; alvos de ≥44px; sem overflow; sem popup aninhado; scroll lock; Escape e retorno de foco; teclado (Enter no disclosure, Tab até Boss, Enter seleciona); inert; Boss fixado e atual; Timer sobre Boss preserva a dinâmica; Buzzer na área principal; rail 1024/1440 com altura igual à do primário e recolher/expandir; Teams ON (Equipes/Placar) mantém 7.
- `e2e/arena-navigation-drawer.spec.ts` (CSS real): bloco secundário contido em 320–1440 e alvos de ≥44px no sheet.

Executar: unitários, typecheck, lint, format:check e os três specs E2E acima em Chromium e WebKit. O guard de erros do navegador não foi relaxado. O spec de mocks adiciona rota para `/timers` (lista vazia).

## Riscos e limites

- Mudança de hábito: Timer, Pontuação rápida e Buzzer descem para o bloco secundário, e Boss exige um clique a mais. Não há telemetria de uso; trata-se de uma hipótese a validar com docentes (gate de I5_ARENA_CURADORIA).
- A revisão independente preservou o botão e o foco quando fixado, com aria-disabled e descrição acessível; o teste cobre a tentativa de recolher via teclado. A transição assíncrona real de outro cliente não foi diretamente exercitada.
- `aria-controls` aponta para a seção que contém o próprio botão; as entradas são montadas sob demanda.
- A dica de Buzzer/Timer/Pontuação rápida usa title e aria-description; o nome acessível foi mantido para estabilidade. Validação física com leitor de tela segue pendente.
- No rail compacto (54–74rem) o disclosure aparece apenas como chevron, com nome acessível e `title`.
- Pendentes: aceite docente, iPhone físico, projetor físico, CI integral e API real.

## Homologação local independente

Claude Code 2.1.332 executou a implementação sob permissão restrita a leitura/edição, sem shell, commits, MCP ou operações externas de ferramentas. A revisão independente ajustou a descrição acessível das ferramentas e preservou o controle de expansão com aria-disabled quando fixado. O teste também abre a Pontuação rápida sobre o Boss sem trocar a dinâmica. A primeira compilação falhou no tipo do helper E2E; o Claude corrigiu e o build seguinte passou.

- 750/750 unitários frontend no estado final; TypeScript, build de produção, format:check (escopo existente), diff check aprovados. ESLint dos arquivos alterados: 0 erros, 17 avisos; não silenciados.
- Rodada 1: 28/28 Chromium e WebKit; 14 testes de geometria com CSS real, 12 testes com APIs simuladas (MOB24, I5.6, I5.2b, I5.3), 2 E2E reais das sete dinâmicas em oito larguras 320–1920.
- Rodada final após revisão de foco: 12/12 (6 cenários repetidos, 6 novos), incluindo 4 mocks I5.6 e 8 integrados com API/PostgreSQL reais. Validados navegação de todas as dinâmicas, XP idempotente e reversão, som do Timer com drawer fechado e mute persistente. O teste de áudio instrumenta osciladores, não mede som físico. 34 E2E distintos, 784 casos distintos incluindo unitários, não 790. 22 cenários da primeira rodada não repetidos após o ajuste final. Banco sintético PostgreSQL 17/V92 e API local descartáveis; flags compartilhadas inalteradas.
- Nenhum backend, migração, dependência, deploy, Notion, Figma ou GitHub alterado. Proposta de hierarquia e redução de catálogo principal, não supressão de todas as entradas auxiliares. Validação pedagógica e visual com responsável segue pendente; não comprovada transição de pin por atualização de outro cliente ou leitor de tela físico.
- Logs /tmp/ramuvi-i56-claude.log, /tmp/ramuvi-i56-unit-final.log, /tmp/ramuvi-i56-type-final.log, /tmp/ramuvi-i56-lint.log, /tmp/ramuvi-i56-format.log, /tmp/ramuvi-i56-build-final.log, /tmp/ramuvi-i56-e2e.log e /tmp/ramuvi-i56-e2e-final.log. Retomar I7.2 e repetir gate integral no SHA definitivo. Lousa separada; não habilitada nesta versão.
