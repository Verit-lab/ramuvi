# v0.14 — piloto de implementação: Home da turma (Teach)

Estado: implementação piloto em revisão, autorizada pelo responsável para começar no código. Não representa homologação visual, conclusão do I1/I2 ou autorização de implantação.

Baseline: main dce5e5c (v0.13.7 RC5 documental). Referências: [planejamento e decisões de produto](https://app.notion.com/p/429f3eb198c3816187d8c1af5ca7ff12), [PR #202](https://github.com/Verit-lab/ramuvi/pull/202). PRs #203 (duplicidade) e #204 (segurança de ingresso) abertos em trabalho separado; não duplicar alterações.

## Escopo

- P1/P4/P5: seção de ingresso na Home com estado retornado pela API; convite ativo sem segredo disponível tem mensagem explícita. Compartilhamento utiliza estado efêmero já existente e valida a vigência antes de copiar/exibir QR. Emissão, recuperação e revogação permanecem na gestão.
- P1: contagem de pedidos a partir do status; diálogo acessível reutiliza a fila de análise existente, sem outra implementação de regras de identidade. Atualização após decisão, ao fechar diálogo e por ação explícita.
- P9: reduzir peso do hero e substituir KPIs isolados por atalhos de Alunos e Atividades que preservam contagens reais.
- Preservar a capacidade Classroom Hub, a ação de Arena, o aviso de estudos, as integrações e as rotas. Nenhuma mudança de backend, configuração, flags ou dependências.
- C4.3: os estilos locais continuam a consumir os tokens semânticos existentes. Não substituir tokens globais ou fontes antes de reconciliar o kit visual, a escala tipográfica e os fundamentos no I1. O piloto permite avaliar estrutura e interação, não é entrega final da marca.

## Verificação local

- npm run typecheck: aprovado.
- npm test: 664/664 aprovados.
- ESLint dos componentes alterados e testes do piloto: sem erros ou avisos novos. ArenaApp já apresenta dois avisos preexistentes de setState em effect.
- git diff --check: aprovado.
- E2E de convite revisado (cenário de pedido pendente, análise, aprovação, QR e reload sem segredo persistido), ainda não executado no navegador. Não havia stack isolada da baseline 0.13.7 identificada nesta execução; stack existente 0.13.6 não foi alterada.
- Pendentes: revisão visual desktop/mobile, temas claro/escuro, navegação por teclado, E2E Chromium/WebKit com flags equivalentes à produção e integração das correções de ingresso.

## Gate e continuidade

PR independente em rascunho. Integrar após conciliar #202–#204, aprovar os fundamentos e avaliar a tela real em ambiente de homologação. Depois, aplicar o mesmo sistema visual aos demais fluxos Teach, Learn, Arena, Projetor e superfícies públicas em fatias. Não alterar a worktree existente feat/v014-learn-navigation.
