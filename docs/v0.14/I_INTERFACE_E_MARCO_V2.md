# Ramuvi Interface v2 — E Marco Segmentado
Data 04/12/2026. Base ac57b396. Aprovação: composição final da conversa; Marco Segmentado nos controles locais, restantes desenhos preservados conforme a proposta.
## Escopo
- Canonical TS e SVGs exportáveis: manter IDs e back/forward; redesenhar chevron/expand/collapse, alias chevron-down, entry/logout, settings/filter/search/activities/journey; acrescentar close/tools; add e demais caminhos intactos. 40 IDs, 39 geometrias distintas devido ao alias. 16 Classroom e marca institucional C4.3 intactos.
- Consumidores: componentes compartilhados, equivalências semânticas na Arena, seletor de dinâmicas com tools, importação com expand/collapse. Não substituir o grid de Turmas por tools. Não modificar callbacks, rotas, foco, contratos ou tokens de cor.
- Motion: microfeedback de pressão do fechamento com token existente; reduced motion. Storyboards mais expressivos não fazem parte desta fatia.
- Validar paridade SVG, geometria e distinção semântica, TypeScript, unit, lint, E2E do Teach/Arena, build. Homologação física e CI integral separadas. Sem API, banco ou dependência. Rollback ac57b396.

## Evidências
- TypeScript, lint escopado, 735/735 unitários e paridade SVG aprovados. Build candidato aprovado. 20/20 cenários direcionados Chromium/WebKit (10 por navegador), incluindo geometria sintética 320–1440 px e fluxos Teach/Arena com mocks. CI integral, testes de backend real, Figma e aceite físico não verificados. A animação expressiva dos segmentos permanece futura.
