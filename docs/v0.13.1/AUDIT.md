# v0.13.1 Content Explorer & Reuse — Auditoria (I0)

**Data:** 2026-11-25/26 · **Modo:** A0 → A2 · **Branch:** `integration/v0131-content-explorer-reuse` (base `origin/main` `a9a44a0`)
**Convenção:** **[F]** fato verificado (caminho/comando) · **[I]** inferência · **[?]** desconhecido.
**Método:** skill `architecture-evolution` v0.2.0 (`~/.agents/skills/architecture-evolution`, G0–G5).

## 1. Baseline confirmada

| Item | Estado | Evidência |
| --- | --- | --- |
| `origin/main` | `a9a44a00b844ae71b911751d5c2ba8728bfb2848` — squash da PR #181 (v0.13.0) | `git log -5 origin/main` [F] |
| CI pós-merge | run `45720114705` **4/4 ✅** no `a9a44a0` | `gh run view 45720114705` [F] |
| PRs | #181 MERGED; nenhuma PR aberta | `gh pr list --state all` [F] |
| Tags / releases | última pre-release publicada `v0.12.4-rc.2`; **sem** tag `v0.13.0*` | `git tag`, `gh release list` [F] |
| Produção (`ramuvi.io`) | `version=0.12.7`, `buildSha=fe5728c…` (readiness pública) ⇒ schema **V75** [I: inferido pela versão; banco não acessado] | `GET /api/health/ready` [F] |
| Versão dos artefatos (início) | `0.13.0` (`backend/pom.xml`, `frontend/package.json`) | [F] |
| Schema | Flyway **V76** (`V76__content_assets.sql`) | [F] |
| Working tree | só `frontend/AGENTS.md` não rastreado (regra do Next 16, lida e respeitada; **não** incluída em commits) | `git status` [F] |
| Branches locais | `integration/v0130-rich-content-media` (pré-squash, preservada), demais v0.12.x preservadas | [F] |
| Volume `media_data` / backup em produção | **[?]** sem acesso à VPS nesta execução; a v0.13.0 não foi implantada (produção em 0.12.7) | — |

### Baseline de qualidade reexecutada (antes de qualquer alteração)

| Verificação | Registrado | Obtido |
| --- | --- | --- |
| Frontend unit | 614 | **614/614** ✅ |
| Lint | 0 erros / 91 avisos | **0 / 91** ✅ |
| Typecheck | ✅ | ✅ |
| Backend unit / IT · scripts | 288 / 281 · 65 | reexecutados no fechamento (ver `RELEASE_CANDIDATE.md`) |

### Fontes

| Fonte | Resultado |
| --- | --- |
| `docs/v0.13.0/*`, `docs/v0.12.7/V013_READINESS.md`, `docs/CONTENT_CANONICAL_MARKDOWN.md`, ADR-0073/0078/0079/0080/0081/0082/0083 | Lidos. Títulos confirmados; **todos com status "Proposto"/homologação pendente** (nenhum aceito formalmente). |
| `CLAUDE.md` / `AGENTS.md` na raiz | **Inexistentes** [F]. Só `frontend/AGENTS.md` (não rastreado). |
| Skill `architecture-evolution` | Encontrada localmente (`~/.agents/skills/architecture-evolution`, v0.2.0); usada como método. Nenhuma skill nova instalada (não houve necessidade comprovada). |
| Notion (planejamento) / Figma | **Não consultados** nesta execução: o escopo da v0.13.1 veio completo no pedido e nenhuma tela nova exigiu referência visual além do Design System existente. Requisitos registrados só nessas fontes **não** foram considerados. |

## 2. Achados e matriz

Classe: **D** defeito · **L** limitação conhecida · **T** dívida técnica · **R** requisito novo · **O** oportunidade.

| ID | Sev. | Classe | Achado | Evidência / localização | Solução | Teste de caracterização / aceite | Risco · rollback |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A-01 | P1 | R | Clicar num nó do Mapa troca para Leitura e o mapa some | `LibraryWorkspace.tsx` `navigateToContent` → `setViewMode("reading")` [F] | `ContentExplorer` com painel lateral (I2) | `content-explorer.test.ts`; E2E `library-semantic` atualizado (mapa permanece, painel na âncora) | Baixo · reverter `c696e31` |
| A-02 | P2 | D | Nós pai/filho com o mesmo título (`01. X` → `01. X`) | Origem: `addMarkdownSection` cria item com o título do módulo quando ele só tem introdução; a exportação escreve `## X` + `### X` [F] | Projeção visual funde cadeia de filho único homônimo (âncoras preservadas); exportação escreve uma vez (ida e volta preservada) | `content-explorer.test.ts`; `JourneyLibraryExportIT.v0131WritesASoleNamesake…` | Baixo · documentos já exportados não mudam |
| A-03 | P1 | R | Não existe "Nova Jornada a partir da Biblioteca" | `LibraryWorkspace` só "Adicionar a uma Jornada" em rascunho [F] | Origem `LIBRARY` resolvida no backend; fluxo único para Biblioteca e assistente (I4–I6) | `ContentIngestionServiceTest` (4), `LibraryJourneyCreationIT` (4), `library-journey.test.ts` | Médio · reverter `847b8ff`/`02f350d` |
| A-04 | P2 | T | Materialização de rascunho pulava o canonicalizador (sem outline/hash; sem validação de HTML estático e de referências de mídia) | `JourneyDraftMaterializationService` (v0.13.0 AUDIT §2 fato 3) [F] | `LearningResourceService.createMaterialized` para todo item materializado | `LibraryJourneyCreationIT.refusesForeign…` (mídia desconhecida recusada); ITs existentes verdes | Médio: imports com `html-static` inválido passam a ser recusados com motivo (antes eram gravados) |
| A-05 | P2 | D | Adapter Markdown dividia em títulos dentro de cercas `~~~` e de destaques `<aside>` | `MarkdownSourceAdapter.normalize` só reconhecia ```` ``` ```` [F] | Cercas CommonMark (tipo e largura) e `<aside>` sem divisão | `libraryStructuredModeFollowsHeadings…` | Baixo |
| A-06 | P2 | D | No Learn e offline, `<aside>` do Notion seguido de texto na linha seguinte abria bloco HTML CommonMark e `skipHtml` **apagava o texto do destaque** (divergência de segmentação, revisão v0.13.0 P3-9 subestimada) | `JourneyContentReader`, `OfflineJourneys` sem `splitNotionAsides` [F] | `SegmentedMarkdown` (Learn) e segmentação inline (offline) | `markdown-hardening.test.ts` | Baixo |
| A-07 | P3 | D | SSRF: 64:ff9b:1::/48 (NAT64 local), Teredo, ORCHID, benchmarking e 100::/64 classificados como públicos | `SafeMediaFetcher.isPublic` [F] | Faixas bloqueadas | `SafeMediaFetcherTest.addressClassification` | Baixo |
| A-08 | P3 | D | Allowlist padrão incluía `s3.us-west-2.amazonaws.com` (estilo de caminho alcança **qualquer** bucket) | `application.yml` [F] | Removido; ficam `prod-files-secure…` e `file.notion.so` | `defaultAllowlistNamesOnly…` | Baixo: se o Notion servir por outro host, a imagem vira REVIEW (upload manual), nunca download livre |
| A-09 | P3 | D | PNG 16 bits/canal decodifica com 8 B/px; o teto de 40 MP assumia 4 B/px | `RasterImageProcessor.decode` [F] | Limite pelo tamanho decodificado (`bytesPerPixel`) | `sixteenBitImagesAreBounded…` | Baixo |
| A-10 | P3 | L | Render Mermaid que nunca termina bloqueia a fila de todos os diagramas da página | `mermaid-render.ts` [F] | Tempo limite de 10 s com fallback visível; travamento síncrono do layout continua possível (worker não justificado) | `MERMAID_RENDER_TIMEOUT_MS` no contrato | Baixo |
| A-11 | P3 | L | Imagens externas sumiam em silêncio | `SafeMarkdown` `MarkdownImage` → `null` [F] | Nota "Imagem externa não importada" (nunca carregada) + lista no editor com "Substituir por upload" | `content-media.test.ts`, `markdown-hardening.test.ts` | Baixo |
| A-12 | P2 | R | Importação direta do Notion para Jornada não internaliza mídia | v0.13.0 RC §I4 (decisão) [F] | Opção explícita "Com imagens (salvar na Biblioteca)" no assistente → ingestão segura da Biblioteca → fluxo `LIBRARY` (I7) | `library-journey.test.ts` | Baixo |
| A-13 | P2 | L | Monitoramento de ocupação do volume de mídia inexistente | v0.13.0 OPERATIONS §1 [F] | `media-capacity.sh` (OK/WARN/CRIT, somente leitura) + unidades systemd de exemplo | `test_media_capacity.py` | Baixo |
| A-14 | P2 | L | `rehearse-recovery.sh` não ensaiava mídia | v0.13.0 OPERATIONS §3 [F] | Ensaio integrado banco + mídia a partir de V76 | Execução real: `RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=76 MEDIA_SYNTHETIC_RESTORED=1` | Baixo (projeto Compose efêmero próprio) |
| A-15 | P2 | T | Seleção de contrato por cabeça de schema não distingue duas releases na mesma cabeça | `release-gate.sh`, CI [F] | Herdeira `0.13.1|76` registrada; gate e CI escolhem pelo **número da versão**; contrato v0.13.0 ganhou o modo herdeira (padrão ADR-0079) | `test_release_lineage.py` | Baixo |
| A-16 | P3 | L | Mídia offline sem AAD no AES-GCM | v0.13.0 revisão P3-8 | **Adiado** (ver §3) | — | — |
| A-17 | P3 | L | Assets internalizados na **prévia** do Notion ficam órfãos se a prévia é cancelada | `LibraryIngestionService` grava assets no preview [F] | **Inventariados** por `media-inventory.sh` (não apagados; retenção é decisão humana) | — | — |
| A-18 | P3 | L | Placeholder de imagem sem dimensões reais | v0.13.0 revisão P3-4 | **Adiado** para v0.14 (exige expor largura/altura ao leitor e muda o contrato de resolução) | — | — |
| A-19 | P3 | L | Flaky WebKit `I1 — central da turma` (WebSocket fechado em CONNECTING) | CI v0.13.0 | **Não reproduzido** nesta execução; sem relação com v0.13.1; não adicionado ao ruído permitido | — | — |
| A-20 | P3 | L | `pwa-upgrade-recovery` falha no WebKit ("internal error" ao navegar offline) | v0.13.0 RC (baseline `fe5728c`) | Limitação do runner WebKit/Playwright com SW + offline; **não** declarada compatibilidade Safari/iOS; exige homologação física | — | — |
| A-21 | P3 | T | Hash do objeto não é reverificado ao servir | v0.13.0 revisão P3-7 | **Adiado**: custo por requisição; `media-inventory`/`verify-media-backup` cobrem integridade em repouso | — | — |

### Itens da v0.13.0 confirmados como já resolvidos (não reabertos)

SVG com só `viewBox` (I9 v0.13.0), mídia offline interrompida reaproveitada (P2-1), texto Windows-1252 (P2-3), UUID leniente (P3-1), legenda do Notion (P3-2), backup offsite com mídia cifrada (P1-1).

## 3. Adiamentos justificados

- **AAD na mídia offline (A-16):** exigiria versão nova do pacote (v3) e migração do IndexedDB no aparelho; o ganho é contra troca de blobs **dentro** do mesmo banco cifrado por conta (atacante já com acesso ao perfil). Benefício baixo frente ao risco de quebrar pacotes baixados — fica para quando o pacote precisar mudar por outro motivo.
- **Worker para Mermaid:** o tempo limite libera a fila; um worker isolado exigiria DOM virtual (Mermaid depende de DOM) e nova infraestrutura sem necessidade comprovada.
- **Atualização "no lugar" de etapas estruturadas:** não há mapeamento estável entre partes de revisões diferentes; o painel de uso informa a nova revisão e o professor cria a nova estrutura explicitamente (sem alteração silenciosa).
- **Nova revisão de Jornada publicada sem interromper alunos:** exige avaliação de progresso/publicação (fora do escopo seguro desta release). Mantido o contrato: só rascunhos recebem conteúdo; snapshots publicados mudam apenas por "Atualizar snapshot".
