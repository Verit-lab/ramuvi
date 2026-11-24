# Ramuvi v0.12.4 — Teach: visibilidade das Jornadas e cards compactos

Data: 23/11/2026. Base: `94d8f73` (PR #166, Home sem card de ingresso). Branch: `feat/v0124-teach-ux-cleanup`. Nenhuma migration, nenhuma mudança backend, nenhuma nova flag.

## Escopo implementado

- **R-03 (professor):** novo aviso contextual quando há >=1 Jornada PUBLISHED e o acesso de estudos da turma permanece desabilitado. Aparece no Início e na aba Jornadas; desaparece quando não há Jornada publicada, a turma está inativa ou estudos foram liberados. O aviso não mente quando fetch da API falha: apresenta erro neutro, sem afirmar publicação.
- **Ação explícita:** professor abre modal acessível “Disponibilizar Jornadas?”, confirma uma mutação já existente na API da turma, recarrega estado e vê feedback. Estudos continuam OFF por padrão; não são ativados só por publicar.
- **Cards de Turmas:** mesma informação, mas altura de indicadores reduzida (5.75rem -> 3.3rem, hints redundantes ocultos visualmente); página prioriza lista e busca.
- **R-29:** estado vazio genérico deixa de exibir ícone legado “A” e usa símbolo neutro de conjunto/grade.
- **R-23 parcial:** textos visíveis “Journey Core” e “A Arena adapta” foram substituídos por copy em português voltada ao professor.

## Evidências

- `npm ci`: dependências instaladas no próprio worktree.
- `npm run typecheck`: aprovado.
- `npm test`: **493/493** testes aprovados (baseline 489, +4 testes de classificação de visibilidade).
- `npm run build`: aprovado, export de rotas Next.
- `npm run lint`: zero erros; avisos preexistentes podem permanecer.
- Playwright com backend Spring real e PostgreSQL 17 **isolado**, a partir do release jar auditado: **1/1 Chromium e 1/1 WebKit mobile**. Cenário: com Jornada PUBLISHED e estudos OFF, aviso nas abas Home e Jornadas, cancelamento no modal não muda flag, confirmação altera flag, aviso desaparece, GET da API comprova, fixture limpa com restauração de estudos OFF.
- E2E do conjunto completo de responsividade e leitura de tela manual ainda não executados nesta branch. A PR não prova entrega integral de R-03 ou R-22.

## Riscos, compatibilidade e rollback

- Usa endpoints existentes `GET /api/journeys?classroomId` e `PUT /api/classrooms/{id}`; sem novo contrato e sem exposição de dados do aluno.
- O estado de visibilidade não é inferido por nome de Jornada ou por mera presença de rascunho.
- A tela do professor faz fetch extra ao abrir Home/Jornadas para detectar publicadas quando estudos OFF. Futuro cache compartilhado poderá reduzir chamadas, sem alterar o contrato atual.
- Desfazer a PR é rollback binário (nenhuma migration), preservando o estado de acesso de estudos já escolhido pelo professor.
- **Ainda pendente:** R-22 diálogos restantes, eventual simplificação estrutural de Overview, R-02, R-08/R-09, fluxos Learn, sessão persistente e aceite real em dispositivo.

Não fazer merge direto na main nem deploy por esta PR; basear a revisão na PR #166 e executar CI/Gates.

## Atualização R-22 (parcial): links de ingresso

- `ClassroomJoinLinkPanel`: substituição de link ativo exige modal acessível “Substituir link de ingresso?” com aviso de revogação. Revogação do link também requer confirmação em modal. Sem alteração de endpoint ou armazenamento de token.
- Playwright repetido **2/2 Chromium + 2/2 WebKit mobile** com API Spring real e PostgreSQL 17 isolado. Além do R-03, abrange geração/cópia/QR, ausência de persistência após reload e cancelamento dos dois diálogos de ação sensível.
- Outros usos legados de `window.confirm` (ex.: encerramento de aula) seguem pendentes e não foram alterados nesta PR.


## Complemento R-22/R-23

- O menu do aluno agora abre diálogo acessível para **remover da turma**, em vez de `window.confirm`, sem tocar nos dados do aluno até confirmação.
- As mensagens restantes `A Arena...` no fluxo de criação/importação de Jornadas foram reescritas para descrever ação e resultado, preservando nomes técnicos de APIs. O texto da sessão em `ArenaApp` usa `aula ao vivo`.
- O restante dos `window.confirm` do código continua como débito de UX e deve ser tratado em uma PR específica após separar contratos destrutivos/rascunhos. Não declarar R-22 completamente fechado.
