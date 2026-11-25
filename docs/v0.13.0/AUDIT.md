# v0.13.0 Rich Content & Media — Auditoria (I0)

**Data:** 2026-11-24 · **Modo:** A0 (leitura) · **Branch:** `integration/v0130-rich-content-media`
**Convenção:** **[F]** fato verificado no código (caminho:linha) · **[I]** inferência · **[?]** desconhecido.

## 1. Baseline

| Item | Estado |
| --- | --- |
| `origin/main` | `fe5728c` — merge do PR #180 (v0.12.7). Igual à baseline informada. |
| CI da main | run `45531289293`: backend, frontend e v0.12.2 isolado ✅; E2E Chromium em execução no momento da auditoria (ver `RELEASE_CANDIDATE.md` §Baseline). |
| Versão dos artefatos | `0.12.7` (`backend/pom.xml:16`, `frontend/package.json:3`). Nenhuma tag `v0.12.7*` publicada; última pre-release `v0.12.4-rc.2`. |
| Schema | Flyway **V75** (`V75__classroom_join_link_recoverable_secret.sql`). |
| Stack confirmada | Spring Boot 4.1.0 / Java 21 / Jackson 3; Next.js 16.4.6, React 19.2, react-markdown 10.1, remark-gfm 4.0.1; Playwright 1.62; testes unitários do frontend com `node --test` (só `lib/**/*.ts` e `tests/**/*.ts` são compilados). |
| Arquivo local preservado | `frontend/AGENTS.md` (não rastreado; regra do Next 16 — ler `node_modules/next/dist/docs/` antes de escrever código Next). Não incluído em commits. |

### Fontes

| Fonte | Resultado |
| --- | --- |
| Repositório / ADRs / docs v0.12.7 | Lidos. ADR-0058 (shell PWA), ADR-0073 (offline: texto, 80 itens/2M chars, AES-GCM, flag OFF), ADR-0078 (follow por âncora canônica), ADR-0079 (linhagem; **Proposto**), ADR-0053 (operador docente único — restrição vigente). |
| Notion — planejamento | Lido. Conteúdo é histórico da v0.12 (até v0.12.4); **sem decisões específicas da v0.13**. |
| Notion — registro canônico de produto (`403f3eb1…`) | **Indisponível** (404 para a integração conectada). |
| Discussão Rich Content (chatgpt.com/share) | **Indisponível** (página só renderiza com JavaScript; conteúdo não obtido). |
| Figma | Não consultado nesta etapa (cota mensal limitada; nenhuma tela nova é exigida antes do I3). |
| Skill `architecture-evolution` v0.2.0 | Instalada localmente a partir de `wesscosta/ai-skills-public` (`84081d0`); proveniência do próprio mantenedor. Usada como método (G0–G5). |

Nenhum conflito entre fontes foi encontrado; a ausência das duas fontes acima significa que requisitos possivelmente registrados nelas **não** foram considerados.

## 2. Pipeline de conteúdo atual

```text
Fonte (manual | Markdown | Notion | arquivo Tika | URL)
  → adapter (MarkdownSourceAdapter, NotionApiPageProvider, ContentFileExtractionService)
  → ContentCanonicalizer (arena-outline-v1)  → learning_resources (body, revision, outline_json, content_sha256)
  → cópias congeladas:
      journey_stages.resource_snapshot_*        (corpo, sem outline)
      learning_resource_snapshots (V73)         (corpo + hash próprio, sem outline)
      arena_material_publications (V57)         (corpo + outline_json + parser_version + hash canônico)
      journey_overwrite_snapshots (V67)         (JSONB de rollback)
      pacote offline (cliente, AES-GCM)         (texto)
```

**[F]** Fatos relevantes:

1. **Revisão.** `LearningResource.revision` só avança quando `body/format/sourceUrl/sourceLabel` mudam (`content/LearningResource.java:137,151`). Não há estado rascunho/publicado no recurso; o aluno sempre lê uma cópia (estágio, snapshot ou publicação).
2. **Dois hashes diferentes.** Canonicalizer: `SHA-256(FORMAT\nbody)`. Snapshot de compartilhamento: SHA-256 de campos unidos por NUL (`content/share/LibraryShareService.java:277-287`). Não são intercambiáveis.
3. **Caminhos que pulam o canonicalizador:** `JourneyReconstructionService:130-134` e `JourneyDraftMaterializationService:95-124` criam recursos sem `outline_json`/`content_sha256`.
4. **Imagens são removidas ou recusadas em todos os caminhos:** `SafeMarkdown` (`img: () => null`, `skipHtml`); `MaterialPresentationSafetyPolicy` recusa `![..](`, `<img|svg|…>`, `javascript:` e `data:` fora de código ao publicar na Arena; blocos `image/file/video/pdf/embed` do Notion não têm `rich_text` e **somem em silêncio** (`NotionApiPageProvider.blockText:118-132`); Tika extrai só texto.
5. **Nenhum download de URL arbitrária** existe no backend: todo `RestClient`/`HttpClient` usa base URL fixa ou configurada. Não há proteção SSRF porque ainda não há superfície — o I4 a cria.
6. **CSP** é definida só no frontend (`frontend/lib/security-headers.ts:26-65`, aplicada por `proxy.ts`): `img-src 'self' data: blob:`, `script-src 'self' 'unsafe-inline'`, `object-src 'none'`, `frame-src 'none'`. O backend não envia CSP nas respostas `/api/**`.
7. **Upload existente:** apenas os dois endpoints `file-preview` (multipart, 20 MB; validação **só por extensão**, `ContentFileExtractionService:15`).
8. **Autorização de leitura** (todas fail-closed):
   - Projetor e aluno ao vivo: `GET /api/projector/{code}/material` — código da sessão ativa + publicação ACTIVE + recurso visível/não arquivado (`MaterialPublicationService.publicMaterial:224-248`).
   - Jornada (aluno por dispositivo): `/api/learn/journeys/**` com cabeçalho `X-Study-Token`; matrícula ativa ou código resgatado; capítulo não bloqueado.
   - Jornada (conta verificada): `/api/student-account/study/journeys/**`, sessão OIDC + matrícula ativa.
   - Biblioteca compartilhada: token em corpo JSON (`POST /api/library/shares/preview`), hash, não revogado, não expirado; Minha Biblioteca por conta revalidada no banco.
   - Professor: `ROLE_TEACHER` + CSRF (operador único, ADR-0053).

## 3. Renderização atual

| Superfície | Componente | Observações |
| --- | --- | --- |
| Biblioteca (prévia e leitura), Arena (painel docente) | `AnchoredMarkdown` → `SafeMarkdown` | ids gerados **no frontend** a partir do texto renderizado |
| Jornada / Learn | `JourneyContentReader` → `SafeMarkdown` | tabela com moldura de rolagem |
| Minha Biblioteca / compartilhado | `LibraryMaterialView` → `SafeMarkdown` | |
| Teach (rascunho) | `DraftReviewWorkspace` → `SafeMarkdown` | |
| Projetor, aluno ao vivo | `SafePresentationBody` → `SafeMarkdown linkMode="disabled"` | sincronização por N-ésimo título |
| Offline | `public/offline-journeys.js` (`renderText`) | renderizador próprio, linha a linha |

Há um único renderizador React (`SafeMarkdown`); não há rehype, realce de sintaxe nem sanitizador. Os editores docentes são `<textarea>` simples; a prévia da Biblioteca já usa o mesmo componente da leitura.

## 4. Achados

| ID | Sev. | Achado | Evidência | Destino |
| --- | --- | --- | --- | --- |
| C-01 | P1 | **Âncoras divergem.** Backend gera slug do título **bruto** (com `**`, `` ` ``, `[x](url)` e a própria URL), só ATX, aceita qualquer indentação (linha de código indentada vira título), cercas checadas só pelos 3 primeiros caracteres. Biblioteca gera slug do texto **renderizado** com remark (setext, CommonMark). Navegação do outline da Biblioteca usa `getElementById(anchorDoBackend)` e falha quando divergem. | `ContentCanonicalizer.java:87-150`; `LibraryContentViews.tsx:20-31`; v0.12.7 F-08 | **I1** |
| C-02 | P1 | **Sincronização por posição frágil.** `materialHeading` pega o N-ésimo `h1–h6` e compara o texto removendo só `*_~`; título com link falha (fail-closed: não rola); qualquer título extra que só o frontend reconheça (setext, título em lista) desloca N. | `lib/material-section-sync.ts:34-45` | **I1** |
| C-03 | P2 | Ids da Biblioteca são calculados por efeito colateral durante a renderização (contador compartilhado); sob StrictMode de desenvolvimento podem receber sufixos duplicados. | `LibraryContentViews.tsx:33-40` | **I1** |
| C-04 | P2 | O outline do backend expõe o título com marcação Markdown bruta na Estrutura/Mapa (`**SQL**`). | idem C-01 | **I1** (parser v2) |
| C-05 | P2 | Leitor offline sem paridade: sem tabelas, links, listas, ênfase; `#`–`####` → `h4`; H5/H6 como texto. | `public/offline-journeys.js:135-144`; v0.12.7 F-09 | **I8** |
| C-06 | P2 | Lista offline mostra pacotes de todas as contas do dispositivo; expiração por relógio local; pacote expirado não é removido. | v0.12.7 F-10/F-11 | **I8** |
| C-07 | P2 | Blocos de mídia do Notion são descartados sem aviso ao professor. | `NotionApiPageProvider.java:118-132` | **I4** |
| C-08 | P2 | Upload de arquivo para extração valida apenas a extensão. | `ContentFileExtractionService.java:15` | **I4** |
| C-09 | P3 | Dois caminhos de Jornada criam recursos sem outline/hash. | §2 item 3 | registrar; corrigir só se o I2/I9 exigir |
| C-10 | P3 | `RestClient` sem timeouts configurados (integrações). | §2 item 5 | fora do escopo, exceto o cliente de mídia do I4, que terá timeouts próprios |
| C-11 | P3 | Normalização de título em 4–5 cópias (`material-title-dedupe`, `material-section-sync`, `LibraryContentViews`, backend, offline). | V013_READINESS §4 | I1 remove a cópia da Biblioteca; demais mantidas com propósitos distintos (deduplicação de título ≠ âncora) |
| C-12 | P3 | Link de recurso `LINK` na Biblioteca renderizado sem `safeExternalUrl` (dado do próprio professor). | `LibraryWorkspace.tsx:452` | corrigir no I1 (1 linha, mesma política) |

### Superfícies de ataque que a v0.13 introduz

Upload binário (polyglots, bombas de descompressão, exaustão de disco/memória), SVG ativo, download do Notion (SSRF, redirecionamento, DNS rebinding), IDOR em assets, cache entre contas, vazamento de mídia revogada, Mermaid (DoS por complexidade, SVG gerado) e HTML estático (XSS). Tratadas em `MEDIA_SECURITY.md`.

## 5. Restrições que condicionam o desenho

- **Operador docente único** (ADR-0053): há uma única identidade de professor por implantação. "Proprietário" de asset é registrado para o futuro, mas a fronteira real é professor × aluno × público (projetor).
- **Cabeçalho, não cookie**, autoriza a Jornada por dispositivo (`X-Study-Token`): `<img src>` não pode enviar o cabeçalho. A resolução de mídia no cliente precisa ser por `fetch` → `blob:` (já permitido em `img-src`), o que também unifica o caminho offline.
- **Cópias congeladas já carregam o corpo**: a referência a um asset numa revisão publicada está no próprio corpo imutável da cópia.
- **CSP não pode ser relaxada** (v0.12.7 F-17).
- **Container do backend roda como `arena`** (não root) e não possui volume; nada persistente pode ficar no filesystem do container (`backend/Dockerfile:15-18`, `compose.yaml:14,127`).
- **Backups cobrem só PostgreSQL** (`scripts/release/backup-postgres.sh`, `verify-backup.sh`, `rehearse-recovery.sh`).
