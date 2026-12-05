# Homologação v0.14 — layout adaptativo de gerenciamento

05/12/2026. Base 466e938c. Correção da regressão visual observada na Home e em Gerenciar turma.

- Breakpoint de largura útil do viewport: 1200 CSS px. Desktop largo: menu lateral sticky, oito destinos, documento contínuo com todas as seções, scrollspy, links internos via rota existente e controle Salvar alterações acessível no menu lateral. Nenhuma seção exige clique para ser renderizada. Histórico e ingresso passam a consultar seus dados ao entrar no documento largo; em modo compacto, permanecem montados somente na respectiva tela.
- Compacto (<1200): índice de gerenciamento, detalhe isolado, botão de retorno ao índice, salva e restaura rascunhos ao alternar seções e redimensionar. Links profundos e histórico do navegador preservados. Ações de arquivamento/exclusão e confirmação por nome mantidas.
- Home: Gerenciar turma no cabeçalho em telas largas; no fim da página em compactas, botão de largura integral. Aparência: oito colunas de símbolos no desktop, três ou quatro em compactos. Não alterar os ativos da marca ou o layout global de configurações neste incremento.
- Evidência: 758 unitários; ESLint, TypeScript, build. Primeira rodada E2E selecionada: 10/12, os dois casos pendentes exigiam quatro colunas em desktop. Após especificar grade de oito e aguardar troca real do layout, reexecução 4/4 (Chromium e WebKit), incluindo breakpoint, rascunho, navegação e deep link. 12 casos distintos aprovados ao longo das rodadas; API simulada. Não representa CI integral, dispositivos físicos ou deploy.

## Refinamento aprovado — ação contextual (05/12/2026)

A opção A substitui a posição inicial junto ao título da turma. Desktop a partir de 1200 CSS px: botão secundário com InterfaceSymbol settings, alinhado à direita de Início, Jornadas, Atividades e Arena, sem integrar o tablist nem criar uma quinta aba. O título e o símbolo decorativo permanecem livres. Em tablet/mobile (<1200), manter apenas o botão de largura integral no fim da Home. Reutilizar o mesmo fluxo de gerenciamento, sem API nova. Validação local: 759 unitários, ESLint, TypeScript, build e 10 E2E (Chromium/WebKit), incluindo 320–1920 px, temas, teclado, retorno e acesso nas três abas. E2E com API simulada; CI remota e publicação não realizadas.
