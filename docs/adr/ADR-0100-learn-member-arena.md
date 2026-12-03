# ADR-0100 — Arena de membros dentro do Learn

- Status: Aceito
- Data: 2026-12-03
- Complementa ADR-0076 D4/D5 e ADR-0075; preserva ADR-0098.

## Contexto

O ingresso com conta redirecionava para /join e reutilizava a chave de sessionStorage de convidados. Isso fragmentava a percepção do produto e misturava credenciais de origens distintas. O responsável aprovou manter Learn como ambiente do estudante e Arena como funcionalidade, com entrada rápida independente.

## Decisão

- /learn/live/[sessionId] integra o runtime compartilhado StudentJoinFlow à navegação Learn; o backend continua autorizando conta, matrícula, sessão e participação no endpoint de membro existente.
- O token do membro é transferido apenas em memória, uma vez, por até 30s; conferir sessão, estudante e validade após consultar identidade atual. Não armazenar em URL, localStorage ou sessionStorage. Reload exige retomada explícita com nova autorização de conta. Falha de autenticação não recupera por token de dispositivo/convidado.
- /join e códigos existentes preservados. O modo foco é reversível, local à montagem e não altera o runtime. Saída ou navegação desmonta conexão; retomada não implica manter socket ativo em outras telas.
- Falha de autorização, indisponibilidade e catálogo vazio são estados distintos. Não criar matrícula, liberar conteúdo ou mudar feature flags para ocultar erro.

## Consequências

Reutiliza APIs, WebSocket, materiais, atividades e dinâmicas existentes. Não há migrações ou dependências novas. Uma transição de rota que não preserve a memória (reload, navegação completa) requer confirmação para retomar. Testes de navegador simulados comprovam composição e isolamento frontend; autorização real OIDC e revogação precisam de aceite operacional antes de produção. Não equivale a resolver segregação de convidados no backend.
