# Navegação Teach — família modular E
Data: 04/12/2026. Base: 41ed7b0e.
## Plano
1. Evoluir InterfaceSymbol, fonte canônica TS e SVGs exportáveis; substituir back e adicionar forward/expand/collapse. Geometria de 24×24, traço 1,75, segmentação legível em 20px; 38 símbolos. Não criar fonte ou dependência.
2. Arena: retorno contextual B (label Voltar para a turma acima do nome, alinhado à direita), logo à esquerda continua levando a Turmas; desktop usa o mesmo back. Seletor mostra expand/collapse; estados e destinos mantidos.
3. Signature: preservar cápsula integrada e substituir apenas o glifo. Jornadas/Gerenciamento herdam back; Biblioteca, atalhos, Configurações e etapas de Atividades substituem setas literais. Chevrons de detalhes, fechar, ordenação, transferência e revisão de versão permanecem sem alteração semântica.
4. Validar paridade dos SVG, typecheck, unit, regressão Teach e Arena em Chromium/WebKit, nomes acessíveis e foco. Build e deploy exclusivamente frontend preview com rollback 41ed7b0e. Não alterar API, banco, sessão ou histórico.
## Limites
Não é migração indiscriminada de toda a iconografia Learn/Join/projetor nem alteração de regras de navegação. Refinamento de progresso e demais elementos de dinâmica fica separado deste pacote de navegação.

## Evidências
- TypeScript e 734/734 unitários aprovados, incluindo paridade dos 38 SVGs. Lint escopado: zero erros e um aviso preexistente de cleanup de ref na Biblioteca. Build candidato e 44/44 E2E Teach/Arena em Chromium/WebKit com mocks aprovados (22 por navegador); casos de geometria 320–1440px e retorno contextual, símbolo ativo, foco e preservação de destinos. CI integral, API real e aceite físico não verificados.
