# Ramuvi v0.12.4 — PR A: reorganização do Learn e ingresso focado

Data do fechamento local: 24/11/2026 (America/Fortaleza). Base: `94d8f7392bdfac948cc239e7f6e64f8a95b09249`, PR #166. Branch: `feat/v0124-learn-journey-and-teach-cleanup`.

## O que mudou

| ID da auditoria | Estado | Entrega |
| --- | --- | --- |
| R-10 | Parcial | O primeiro acesso em `/learn` foi separado por estados de autenticação, convite, confirmação, pendência e erro, com menos conceitos simultâneos. A conta saiu do cartão de ingresso e ganhou `/learn/conta` dentro do shell. `/learn/entrar` e `/learn/pedido` separados por URL não foram adicionados: a UX equivalente usa estados focados na rota existente para preservar o fluxo de callback OIDC e fragmento. |
| R-11, R-06 | Preservados | Ingresso efetivo vai ao painel, pedido pendente se atualiza via polling visível, recusa tem estado legível e não consulta aba oculta. |
| R-12 | Parcial | Antes da confirmação, a prévia usa texto honesto: pode requerer aprovação, mas não prediz `POSSIBLE_DUPLICATE` sem um contrato seguro próprio. Não inferir correspondência por nome. |
| R-16 | Implementado no escopo próprio | A prévia autenticada recebe `previouslyRejected` para o pedido DA PRÓPRIA conta no link atual; oferece feedback contextual, sem inferir dados de outros alunos. Campo opcional para compatibilidade com backend antigo. |
| R-17 | Implementado | Link inválido/expirado/revogado recebe erro indistinguível e ação de usar outro link, sem tentativa de ingresso incorreta. |
| R-19/R-20 | Implementados na interface | `/learn/conta` no shell reúne identidade do provedor, turmas, cadastro acadêmico e preferências. Backend expõe `academicName` e `preferredName` somente de matrículas verificadas da própria conta. `/learn/profile` redireciona para `/learn/conta`. |
| R-25 | Parcial | Fluxo de convite reduz consultas redundantes; contagens de chamadas e navegação final cobertas em E2E. Regressão transversal de todas as rotas ainda requer baseline. |
| R-28 | Implementado no layout abordado | Ajustada altura/fundo do shell em conteúdo longo, testado com zoom/aumento de texto. |
| R-13/R-18/R-24 | Preservados | Promessa falsa de mesclagem continua removida, convite capturado é explicado, progresso acessível. |

Ajustes foram isolados em componentes de formulários e hook de pedidos; o shell e os estilos específicos usam as convenções existentes. Nenhuma alteração de schema/migração. Endpoints alterados apenas com campos opcionais/aditivos de leitura.

## Evidências realmente executadas

- `mvn -B -ntp -f backend/pom.xml verify`: **BUILD SUCCESS**, relatórios Surefire **224 testes unitários**, Failsafe **257 testes de integração**, sem falhas/erros; PostgreSQL isolado e Flyway até V73.
- Frontend `npm run typecheck`, `npm test`, `npm run build`, `npm run lint`, `npm run format:check`: **504/504 testes unitários, TypeScript, build, lint sem erros e formatação verificada**. Há 99 avisos do lint; são avisos, não falhas de compilação.
- Playwright **26/26 em Chromium e WebKit mobile**, `frontend/e2e/learn-journey-pr-a.spec.ts` com backend local isolado e mocks de API para transições. Inclui ingresso imediato, link inválido, recusa prévia, pedido, várias turmas, diferença entre Google e nome acadêmico, logout, token não persistido em localStorage, 320/390/430/1440/1920 px e sidebar em página longa.
- Testes automatizados complementares já existentes foram atualizados para os novos destinos e copy sem remover a exigência de confirmação/autorização.
- A tentativa de suíte ampliada de E2E expôs **falhas em telas de professor e WCAG AAA**. A execução abrangente foi interrompida depois de reunir evidências; confronto parcial com a base #166 reproduziu as falhas de fixture de turma/contraste. **Não declarar a suíte E2E geral aprovada** por esse resultado e não atribuir todos os erros ao novo patch sem reprodução isolada.

## Segurança e compatibilidade

- Não vincular cadastro acadêmico por nome ou por e-mail não verificado. `academicName` apenas quando há `studentId` vinculado por identidade/convite/aprovação.
- Previews de recusa consultam exclusivamente a conta autenticada e o mesmo link, sem revelar outros cadastros. Tokens não são colocados em logs nem em localStorage; mantém o mecanismo efêmero já existente para fragmento de convite.
- Rota antiga `/learn/profile` preserva redirecionamento; `/learn/login` e `/join` não foram removidas.
- Nenhum merge ou deploy realizado. Rollback por revert e republicação da imagem anterior; não requer rollback de banco.

## Bloqueios e pendências posteriores

- **R-02/D-2**: regra `POSSIBLE_DUPLICATE` exige decisão de produto e revisão de segurança. Não alterada.
- **R-08/R-09/D-3**: link reexibível e código curto precisam de novo mecanismo com expiração/revogação/rate limit. Não implementados.
- **R-04/R-05/D-6**: Spring Session JDBC e timeout explícito requerem ADR/migration e ensaio de reinício. Não implementados.
- R-12 previsão *exata* da necessidade de aprovação ainda exige contrato seguro; entrada por URL própria `/learn/entrar` e `/learn/pedido` não adicionada por dependência de desenho final de Figma.
- R-14/R-15 status histórico e flags de produção ainda precisam reconciliação; outras pendências R-22/R-23/R-29/R-30 e UX do professor ficam na PR B ou backlog.
- Antes de `main`/VPS: CI oficial no SHA da PR, revisão independente do código de identidade, E2E de regressão abrangente com fixtures corretos, login Google real em Android/iOS físico, Figma e rollback.

**Status:** candidato a revisão da PR A, não v0.12.4 estável e não autorização de publicação.


## Revisão independente pós-PR e correções de qualidade

Uma revisão de segurança em 24/11/2026 não encontrou P0/P1. Três problemas P2 foram corrigidos antes da integração: (1) um POST de ingresso bem-sucedido não é reexecutado quando apenas a consulta de atualização falha; (2) recusa anterior com link de aprovação obrigatória impede novo POST inútil; (3) HTTP 400 de integridade/cadastro não é exibido incorretamente como link expirado. Adicionados testes unitários e E2E de regressão. A classificação de erro ainda depende de mensagem conhecida para distinguir link inválido e deve migrar para código de erro estruturado em contrato futuro; não reduz autorização nem propaga mensagem detalhada ao aluno.


## Correção E2E de logout pós-roteamento da conta (24/11/2026)

O gate Chromium crítico da CI #168 detectou uma regressão adicional: `/learn/login` redireciona a um aluno vinculado para `/learn/conta`; após o logout, se um GET tardio/servidor simulado ainda devolvia uma sessão 200, o painel reabria sem escolha explícita. O contrato correto exige barreira de conta até novo login OIDC voluntário ou seleção explícita do acesso por código. `fetchStudentOidcSession` agora rejeita sessões enquanto houver marcador de logout, mesmo diante de resposta 200; somente o clique consciente em Google/Microsoft elimina o marcador para novo fluxo OAuth. O `logoutInThisVisit` e o contador de sessão impedem também que GETs iniciados antes do logout restaurem estado. O teste `verified-journey-i3.spec.ts` é gate obrigatório e deve passar antes do merge.


## CI integrada: novo login voluntário após logout

A execução oficial da PR #172 no commit `3b3f2e3` passou em 3/4 jobs; o único teste falho em 182 testes Chromium foi `learner-stabilization: novo login verificado elimina marcador de saída voluntária`, cuja fixture **assumia incorretamente** que uma resposta HTTP 200 bastaria para renovar uma sessão quando o navegador tinha marcador de logout explícito. Essa expectativa conflita com a barreira de identidade exigida e testada no I3: após sair, é obrigatório clicar num provedor. O E2E passou a simular a escolha do Google e o redirecionamento após OAuth. O código de autorização permaneceu inalterado, e o novo gate continua exigindo que a identidade antiga não abra a conta silenciosamente.
