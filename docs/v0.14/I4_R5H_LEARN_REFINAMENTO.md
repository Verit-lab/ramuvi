# I4.R5h — Refinamento Learn: atividades e entregas

04/12/2026. Base local ada1d513. Fontes: Notion Rodada 02 (429f3eb198c3816187d8c1af5ca7ff12), I4_LEARN_CONSOLIDATION, I4_R5F_PROGRESSO_UNIFICADO, I4_R5G_INTEGRIDADE_AVALIACOES e tokens C4.3 existentes. O Notion ainda descreve etapas anteriores; este registro local é a evidência do incremento. Sem atualização de Figma ou aceite visual novo.

## Entrega

- AcademicWorkNavigation reúne as duas rotas existentes em navegação contextual por links com aria-current, somente quando ambas as capabilities estão habilitadas. Mantém quatro destinos principais; quando catálogo OFF e histórico disponível, a página do catálogo conserva o link isolado para entregas. Não inventa uma nova rota ou widget de tabs com interação ARIA incorreta.
- AcademicWorkPagination compartilha botões anterior/próxima, oculta paginação de página única, conserva retorno de página vazia posterior. Refresh junto ao contexto da lista; estados loading, error, empty e ready continuam distintos. Abertura da atividade não inicia tentativa.
- Lista acadêmica plana, título e turma hierarquizados, prazos em dl, situações textuais com marca visual, ação primária para iniciar/continuar e secundária para visualizar, ações adaptadas no mobile. Tokens existentes, foco e escala do aluno. Histórico apresenta data de revisão da nota somente com devolutiva/nota efetivamente publicada via studentActivityReview.
- Revalida conta e estudante após GET do histórico, como catálogo; abort verifica também antes/depois da revalidação em ambos. Resposta antiga de identidade distinta não é renderizada. É defesa adicional de UI, não garantia de revogação instantânea em aba já aberta nem substituto da autorização do backend. Nenhuma persistência nova de dados.
- Não altera ActivityRunner compartilhado, navegação principal, regras acadêmicas, backend, migrações, dependências ou flags. Foco do modal compartilhado e auditoria integral de acessibilidade ficam no fechamento, não são reivindicados aqui.

## Homologação local

- 746/746 unitários frontend; TypeScript e build de produção aprovados; ESLint dos arquivos alterados sem erros/avisos. Contrato V92 aprovado.
- 14/14 Playwright I4.R5/R5e/R5f/R5h, Chromium e WebKit mobile com APIs simuladas: flags, navegação contextual de ida/volta, estado ativo, página única, prazos, feedback/nota revisada, defesa contra resposta de conta anterior, regressão de paginação e estados, runner e recuperação de resposta perdida. Geometria 320/390/768/1440 px em claro/escuro com alvos visíveis >=43,5 px (tolerância de 0,5 px para 44 px); axe-core WCAG A/AA até 2.1 sem violações na área main de ambas as listas em desktop nos dois temas, com devolutiva expandida no histórico. Não é auditoria WCAG integral.
- 6/6 unitários backend selecionados + 2/2 AsyncActivityBrowserIT + 1/1 SelectiveOfflineBrowserIT com frontend produção e PostgreSQL real, OIDC sintético. Entrega, rubric snapshot, revisão, histórico, Jornada 100% e offline/revogação passaram. Nenhum pageerror nesta rodada; não prova eliminação da intermitência WebKit anterior.
- Total 769 casos distintos executados e aprovados (746+14+6+3). Suíte integral backend/E2E, dispositivo físico, OIDC externo, teste de escala ampliada, Figma e aceite visual operacional pendentes. Sem deploy ou push.

Próxima frente local: I6 — auditoria de landing, conta, configurações, mensagens e tokens restantes; selecionar correções por evidência, não redesenhar novamente áreas aprovadas. I7 consolida homologação, segurança, acessibilidade, carga, backup/restore/rollback e validação CI no SHA final conforme LOCAL_CONSOLIDATION.
