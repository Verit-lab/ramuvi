# Ramuvi v0.12.7 — Architecture & Quality · I0 Auditoria

**Data:** 24/11/2026 · **Modo:** `audit` → `refactor` (A0–A3 autorizados; A4 — merge, VPS, dados, release estável — **não** autorizado)
**Baseline:** `origin/main` = `e770ec6` (merge da PR #179), confirmada por `git fetch` + `git log -5 origin/main`; CI da main [45507550919](https://github.com/Verit-lab/ramuvi/actions/runs/45507550919) = 4/4 jobs `success` no mesmo SHA.
**Árvore local:** limpa, exceto `frontend/AGENTS.md` não rastreado (gerado pelo `next dev`; lido, não incluído nem removido).

> Convenção: **[F]** fato verificado no código/execução · **[I]** inferência · **[H]** hipótese. Gravidade P0–P3. Tipo: **D** defeito · **T** dívida técnica · **G** lacuna funcional · **P** preferência.

## 1. Fontes e divergências

| Fonte | Situação |
| --- | --- |
| Código `e770ec6`, ADR-0025/0058/0065/0073/0077/0078 | Lidos (ADR-0025 trata versionamento `0.3.x`; regras gerais seguem válidas) |
| Relatórios v0.12.4–v0.12.6 (`REFACTOR_BACKLOG`, `AUDIT`, `RELEASE_CANDIDATE`) | Lidos; riscos R-1…R-6 tratados em §3 |
| Skill `architecture-evolution` v0.2.0 (`~/.agents/skills`) | Aplicada (G0–G5) |
| Notion, Figma | **Não consultados nesta execução.** Nenhuma alteração visual global foi feita; a nova tela do projetor reutiliza o estilo da Enquete |
| Auditorias delegadas (leitores de conteúdo; identidade/offline/WS) | Usadas como pistas; **todo achado abaixo foi reverificado no código** antes de agir |

Divergência registrada: [F] não há tag `v0.12.5*`/`v0.12.6*`; tags vão até `v0.12.4-rc.2`, metadados em `0.12.3`.

## 2. Baseline medida (em `e770ec6` ou antes de qualquer alteração)

| Indicador | Valor | Como |
| --- | --- | --- |
| CI main | 4/4 | `gh run view 45507550919` |
| Lint frontend | 0 erros, **102** avisos: 59 `set-state-in-effect`, 24 `exhaustive-deps`, 10 `no-unused-vars`, 4 `no-img-element`, 2 diretivas obsoletas, 3 outros | `eslint -f json` |
| Testes unitários frontend | 537 | `npm test` |
| Requisições a `/api/student-account/capabilities` por carga de `/learn` e `/learn/live` | **2** (StudyShell + MemberLiveClasses) | leitura de código; asserção E2E adicionada |
| Contratos de release executados pela CI | apenas `verify-v0.10` (cadeia v0.6→v0.10) | `ci.yml` |
| Contratos históricos na árvore | `verify-v0.12.3` **passa**; v0.12/0.12.1/0.12.2 isolados falham por pin de versão (esperado, substituídos) | execução local |
| Tamanho | `ArenaView.tsx` 1.732 · `ProjectorView.tsx` 1.148 · `ArenaApp.tsx` 709 linhas | `wc -l` |
| Schema | V75 (V74 Spring Session, V75 segredo recuperável do link — ambas aditivas) | migrations |

## 3. Achados

| ID | Grav. | Tipo | Achado | Evidência | Tratamento | Estado |
| --- | --- | --- | --- | --- | --- | --- |
| F-01 | **P1** | D (segurança) | Qualquer principal autenticado em `/ws/sessions/{id}` era registrado como **professor**. Conta de aluno OIDC (`ROLE_STUDENT`) também tem principal → receberia `QUIZ_STATE` com gabarito antes do reveal e nomes civis (`PARTICIPANT_CONNECTED`). UUID da sessão é público via `/api/projector/{code}` | `SessionSocketHandler.afterConnectionEstablished` (`getPrincipal() != null`); `StudentOidcUserService` concede `ROLE_STUDENT` | Exigir `Authentication` autenticada com `ROLE_TEACHER` | **Corrigido** `f23d369` + `TeacherSocketAuthorizationTest` |
| F-02 | **P1** | D (privacidade) | Conta OIDC ativa + Jornadas por conta desligadas (404) → `verifiedStudyAccess()` voltava silenciosamente a `DEVICE` e usava **todos** os `arena-dev-device:*` do navegador (de outros alunos); a página de conteúdo ainda **gravava progresso** com eles. `/learn/live` já falhava fechado | `verified-study-api.ts:41-44`; `study-api.ts` `studyDeviceClaims`; E2E que consagrava o fallback | Falhar fechado com mensagem; sair da conta é a escolha explícita do modo código | **Corrigido** `ff70c2d`; E2E invertido + E2E de convidado |
| F-03 | **P1** | D (governança) | `release-gate.sh` não conhecia V74/V75: candidata V75 era validada como schema 73 | ramos `elif` do gate | Ramo V75 → contrato v0.12.7, schema 75 | **Corrigido** (I9) |
| F-04 | P1 | T (governança) | CI só executava `verify-v0.10`; contratos v0.11–v0.12.3 nunca rodavam | `ci.yml` | CI executa o contrato-cabeça (cadeia completa) | **Corrigido** (I9) |
| R-5 | P2 | T | Metadados `0.12.3` × entregas v0.12.4–v0.12.6; pins de versão espalhados em 5 verificadores | `check-metadata.sh`, `verify-v0.1*` | Linhagem explícita (ADR-0079) + metadados `0.12.7` | **Corrigido** |
| R-1 | P1 | G | Formativo · Verificar aprendizagem sem projeção | v0.12.6 A-02 | Contrato público aditivo (agregados) + render no projetor | **Implementado** `f548e44`, `945d6a9` |
| R-2 | P2 | G | Versão implantada não observável (frontend sem identificação; backend sem versão) | `HealthController`, `Dockerfile` | `build-info` + `version` no health; `<meta name="ramuvi-build">` | **Implementado** (I9) |
| R-3 | P2 | T | "Votação" em mensagens do backend | `PollService`, `PollRound`, `ActivityStepService`, `SessionSocketHandler` | Textos → Enquete; histórico preservado; busca aceita os dois termos | **Corrigido** `e74864b` |
| R-4 | P2 | D (a11y) | `Tabs` sem `tabpanel`/`aria-controls`/`aria-labelledby` | `components/ui/Tabs.tsx` | Painel único controlado pela aba ativa; ids por `useId` | **Corrigido** `945d6a9` |
| R-6 | P3 | — | Localização do Formativo após a reorganização | E2E `critical-flows` (aba "Formativo"), atalho de Evidências | Preservado; nenhuma entrada redundante reintroduzida | **Verificado** |
| F-05 | P2 | D (privacidade) | Quiz em `READY`: projeção pública ocultava o enunciado mas publicava o texto de todas as alternativas | `QuizService` (distribution com `option.text()` sem `exposeQuestion`) | Sem distribuição pública em `READY` | **Corrigido** `ea16fae` |
| F-06 | P2 | T (desempenho) | 2 requisições idênticas de capacidades por carga | `StudyShell`, `MemberLiveClasses` | Compartilhar só a requisição em voo (sem cache entre contas) | **Corrigido** `47f7a18`: 2 → 1 |
| F-07 | P2 | T (duplicação) | Política de URL dos leitores copiada em 5 lugares | `SafeMarkdown`, `JourneyContentReader`, `LibraryMaterialView`, `ArenaContextualMaterial` (só https), `offline-journeys.js` (sem links) | `lib/content-links.ts` para as 3 cópias idênticas; a regra mais estrita do Arena foi mantida | **Corrigido** `d2379a8` |
| F-08 | P2 | T (contrato) | Âncoras de títulos: backend (`ContentCanonicalizer`, Markdown bruto, remove `\p{M}`) e Biblioteca (`AnchoredMarkdown`, texto renderizado, remove só U+0300–036F) divergem para títulos com link/acentos raros | readers audit | Contrato único é pré-requisito da v0.13 | **Adiado** → `V013_READINESS.md` §4 |
| F-09 | P2 | T | Leitor offline tem renderizador próprio (tabelas/links como texto; `#`–`####` → `h4`) | `public/offline-journeys.js` | Paridade exige renderizador portátil | **Adiado** → v0.13 |
| F-10 | P2 | D (integridade) | Dispositivo compartilhado: lista offline mostra pacotes de **todas** as contas e qualquer pessoa pode removê-los (sem vazamento: conteúdo cifrado) | `offline-journeys.js` `refreshList` | Filtrar pela conta atual exige saber a conta offline — decisão de UX | **Adiado** (P2, registrado) |
| F-11 | P3 | T | Pacotes expirados não são apagados; expiração depende do relógio local | `offline-journeys.js`; ADR-0073 já reconhece | Documentado; sem revogação offline instantânea | **Aceito** (limite documentado) |
| F-12 | P3 | T | Logout não remove `arena-dev-device:*` | `student-oidc-api.ts` | Após F-02 a conta nunca os usa; convidado ainda depende deles | **Aceito** |
| F-13 | P2 | T | 91 avisos de lint restantes (59 `set-state-in-effect`) | `eslint` | 11 removidos (código morto); demais classificados | **Parcial** — ver `IMPLEMENTATION_PLAN.md` §I8 |
| F-14 | P3 | T | Testes que leem código-fonte por regex | `markdown-hardening`, `projector-chrome`, `ios-learner-layout`, `release-metadata`… | 3 convertidos para comportamento/invariante | **Parcial** |
| F-15 | P3 | T | `ArenaView.tsx` ~1,7 mil linhas | `wc -l` | **NO REFACTOR**: nenhuma mudança desta release exigiu navegar nele além de 2 pontos; sem dor de mudança demonstrada | **Mantido** |
| F-16 | P3 | — | PRs Dependabot abertas: #158 (frontend, 8), #157 (actions, 4), #131 (backend, 4), **majors** #130 ESLint 10, #129/#132 Tika 4 | `gh pr list` | Não combinadas com esta release (majors exigem análise própria); `npm audit --omit=dev` = 0 | **Adiado** |
| F-17 | P3 | T | CSP com `script-src 'unsafe-inline'` | `lib/security-headers.ts` | Não enfraquecer na v0.13 (HTML estático sanitizado sem script) | Registrado |

**Verificado sem achado [F]:** autorização do projetor por WebSocket (`AUTH_PROJECTOR` exige código da sessão; `ProjectorSocketHandlerTest`); Quiz expõe `correctAnswer` publicamente só após reveal; ranking/buzzer públicos só com `displayName`; leitor offline não usa `innerHTML` (tudo via `textContent`); pacotes offline cifrados (AES-GCM, PBKDF2 250k) e chaveados por `SHA-256(accountId)`; `/api/` e `/ws/` nunca cacheados pelo SW.

## 4. Hipóteses do pedido refutadas ou ajustadas

| Hipótese | Resultado |
| --- | --- |
| Fundir Quiz e Learning Core para projetar o Formativo | **Refutada**: projeção feita com contrato aditivo próprio; domínios intactos |
| Camada física nova de "renderização compartilhada" | **Refutada**: `SafeMarkdown` já é o renderizador comum de todas as telas React; a duplicação real era a política de URL (F-07) e as âncoras (F-08) |
| Biblioteca global de estado / cache de capacidades | **Refutada**: deduplicação da requisição em voo basta e não cria estado entre contas |
| Migration para acompanhar a versão | **Refutada**: schema permanece V75 |
| Zerar avisos de lint | **Refutada**: 59 avisos `set-state-in-effect` são sincronizações com fontes externas; converter exige reescrita com risco de comportamento |
