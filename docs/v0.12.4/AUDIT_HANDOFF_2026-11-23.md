# Ramuvi v0.12.4 | Implementação incremental, evidências e pendências

Data: 23/11/2026. Base auditada: `2532e6d` (`main`). Branch de implementação: `feat/v0.12.4-simplification-evolution`.

**Estado:** implementação local em homologação, não é aceite de release estável nem autorização de merge/deploy. Os seis arquivos da auditoria de 23/11, em especial `05-matriz-de-problemas.md` e `06-plano-de-simplificacao-e-refatoracao.md`, são a origem do escopo. Esta entrega segue a estratégia B (incremental), não a remodelagem estrutural ampla C. Nenhuma migration ou novo contrato obrigatório foi incluído.

## Implementado e caracterizado

| ID | Alteração | Evidência principal |
|---|---|---|
| R-01 | `/join` recusa identidade declarada de aluno com StudentAccount ativa; preserva ingresso de aluno sem conta e ingresso autenticado | `SessionJoinService`; `LinkedStudentDeclaredJoinIT`; `LiveMemberJoinHttpIT` |
| R-03 (parcial) | Painel do aluno distingue turmas com acesso a estudos OFF, sem turmas, sem Jornadas e erro de API, sem afirmar publicação inexistente | `learn-home-state.ts`; `learner-stabilization.spec.ts` |
| R-06 | Atualização de pedido pendente por polling ao aluno, com visibilidade da aba, pausa no logout e transições aprovadas/recusadas | `join-request-polling.ts`; `join-request-polling.test.ts`; `onboarding-simple.spec.ts` |
| R-07 | Professor aprova, vincula ou recusa pedidos em Home e Alunos, sem abrir Gerenciar turma | `ClassroomJoinRequestQueue.tsx`; `classroom-join-requests-inline.spec.ts` |
| R-11 | Após ingresso efetivo e matrícula OIDC vinculada, navegar diretamente ao dashboard, sem loop em Minha conta | `StudentAccountAccess.tsx`; `onboarding-simple.spec.ts` |
| R-13 | Removida promessa de unificação automática de históricos inexistente | `student-oidc-api.ts`; `learn-home-state.test.ts` |
| R-18 | Visitante com convite capturado recebe orientação curta antes do login, sem divulgar token ou turma | `StudentAccountAccess.tsx`; `onboarding-simple.spec.ts` |
| R-21 | Na Central da Turma, aula e ingresso aparecem lado a lado no desktop e empilhados no mobile | `ClassroomHome.tsx`; `ClassroomHome.module.css`; E2E de 320–1920 px |
| R-24 | Progresso da Jornada usa `role=progressbar` e valores ARIA corretos | `learn-home-state.ts`; testes unitários/E2E |
| R-26 (parcial) | Extraída lógica compartilhada de decisões de ingresso e uma única fila docente para 3 telas; duplicação remanescente na geração de links será reavaliada | `classroom-join-link-api.ts`; `ClassroomJoinRequestQueue.tsx`; `ClassroomJoinLinkPanel.tsx` |
| Extra | Home/End em região rolável do `ArenaToolDrawer` compatível com WebKit mobile, preservando atalhos de campos de formulário | `ArenaToolDrawer.tsx`; `classroom-home-responsive.spec.ts` |

## Evidências locais executadas

- Baseline frontend: 474 testes; após as correções: **489/489** testes unitários, TypeScript e build aprovados; lint **0 erros e 97 avisos** (mesma contagem do baseline).
- Backend segurança R-01: **19 testes de integração aprovados**, em PostgreSQL 17 com Flyway V73, inclusive após incorporação da correção à branch principal de trabalho.
- Playwright no backend real de teste, Chromium e WebKit: **48/48** no perfil legado (`APP_CLASSROOM_HUB_ENABLED=false`).
- Playwright com o perfil hub ON: **6/6** em Home/Alunos, incluindo a verificação responsiva de 320 a 1920 px e contratos de aprovação/CSRF.
- Um defeito de rolagem de teclado no WebKit foi reproduzido duas vezes e corrigido; o teste original passou sem relaxar suas asserções.
- O `mvn verify` completo, a CI GitHub e o aceite operacional em HTTPS devem ser registrados com seu resultado efetivo depois da execução. Não inferir verde por existência de logs locais.

## Pendências que impedem declarar toda a auditoria concluída

| ID / decisão | Situação e gate |
|---|---|
| R-02 / D-2 | A regra `POSSIBLE_DUPLICATE` ainda pode enviar ingressantes sem colisão real para aprovação. Não alterada porque exige decisão de produto e revisão de segurança; recomendação da auditoria: pré-vínculo controlado pelo professor, ou aceitar o risco documentado da heurística por colisão real. |
| R-03 / D-4 | Falta aviso com ação contextual no Teach (Home/Jornadas); default OFF foi preservado. |
| R-04/R-05 / D-6 | Sessões ainda são `HttpSession` em memória e o timeout do aluno continua a exigir uma solução explícita. Spring Session JDBC é candidato, mas requer ADR, migration, teste de reinício e ensaio de rollback. |
| R-08/R-09 / D-3 | Link cifrado recuperável e código curto não implementados. Requerem decisão de produto, análise de segredo, migrations e testes de rate limit/revogação. |
| R-10/R-12/R-16/R-19/R-20 | Separação Conta/Ingresso/Pedido, previsão de aprovação/rejeição na prévia e consolidação do perfil exigem contrato, fluxo e revisão em Figma. |
| R-14/R-15 | Documentação histórica e flags **efetivas** da VPS ainda não reconciliadas. Este relatório registra apenas o que foi observado localmente. |
| R-17/R-22/R-23/R-25/R-27/R-28/R-29/R-30/R-31 | Backlog restante, sem reivindicação de correção nesta fatia. O item R-31 é oportunidade, não defeito impeditivo por si só. |

## Gates para integração e publicação

1. CI oficial no SHA da PR, sem falhas e com relatório de backend completo e E2E.
2. Revisão independente do patch de segurança R-01; cenário de conta OIDC autenticada e convidado sem conta cobertos; nenhum fallback por nome para conta ativa.
3. Reconciliar D-2/D-3/D-4/D-6 antes de ampliar as alterações. Uma correção local **não** aprova mudança estrutural por inferência.
4. Testes com login Google real em HTTPS, Android e iPhone físicos; confirmação dos flags e imagem efetiva na VPS, procedimento de backup/restauração e rollback. Sem isso, NO-GO para produção/tag.
5. Sem migration nesta fatia: rollback técnico é reverter os commits e republicar a imagem anterior, mantendo os mesmos dados. Após eventual migration, um plano próprio é obrigatório.

**Estado de release:** candidato a PR de revisão, não v0.12.4 estável. Não fazer merge na `main` ou deploy automático antes dos gates.
