# v0.13.0 — Critérios de aceite

Estado: ⬜ pendente · 🟡 parcial · ✅ verificado (com evidência) · ⛔ não autorizado nesta execução. Compilar não conclui incremento.

| ID | Critério | Verificação | Estado |
| --- | --- | --- | --- |
| AC-I0 | Baseline, fontes, contratos, 12 decisões e modelo de ameaça documentados; ADRs propostas | `AUDIT.md`, `CONTENT_SPEC.md`, `MEDIA_SECURITY.md`, ADR-0080/0081 | ✅ |
| AC-I1.1 | Backend e leitor produzem a mesma sequência título→âncora para todas as fixtures de paridade | `ContentOutlineParityTest` (Java) + `content-anchors.test.ts` lendo o **mesmo** JSON — 20 fixtures nos dois lados | ✅ |
| AC-I1.2 | Outlines v1 já congelados continuam navegáveis (títulos com ênfase/código) e nenhum é recalculado | `content-anchors.test.ts` (v1) + E2E `content-anchors.spec.ts` (v1 congelado); nenhuma migration/UPDATE | ✅ |
| AC-I1.3 | Frontend não calcula slug; ids atribuídos sem efeito colateral de render | `baseSlug`/`headingId` removidos; plugin remark puro testado | ✅ |
| AC-I1.4 | Imagens/diagramas entre títulos não criam âncoras | fixture "imagens e diagramas entre títulos" + E2E | ✅ |
| AC-I1.5 | Regressões de projetor, follow e Biblioteca aprovadas | `npm test` 597/597; `mvn verify` unit 256/256, IT 271 (1 asserção de versão do parser atualizada); E2E Chromium 197 ✅/2 ignorados (= baseline) + 2 novos; WebKit 22 ✅ + 2 novos | ✅ |
| AC-I2 | Volume persistente; escrita atômica; hash verificado; quota; referência só após integridade; autorização contextual com 404 uniforme; nenhuma exclusão automática | `ContentMediaIT` (8), `LibraryShareHttpIT` (mídia compartilhada/salva/revogada), `MediaStoreTest`, `SecurityAndMigrationIT` (V76); volume `media_data` com dono `arena` verificado no stack | ✅ (Jornada dispositivo/OIDC: endpoints sem teste HTTP próprio — I9) |
| AC-I3 | PNG/JPEG/WebP renderizados em todos os leitores com alt, legenda, ampliação acessível, placeholder; polyglot/bomba recusados | `RasterImageProcessorTest` (6: polyglot, EXIF, bomba, disfarce, truncado, WebP); `ContentMediaIT` upload (CSRF/papel/disfarce); `content-media.test.ts`; E2E `content-images.spec.ts` Chromium 2/2 + WebKit 2/2 (Biblioteca) | 🟡 Biblioteca verificada em E2E; projetor/Jornada/compartilhado ligados e cobertos por IT — E2E entre superfícies no I9 |
| AC-I4 | Importação Notion internaliza imagens, relata falhas por item, não persiste URL temporária; SSRF bloqueado (IPv4/IPv6/rebinding/redirect) | `SafeMediaFetcherTest` (allowlist/HTTPS/credenciais/porta, 13 endereços internos recusados antes de conectar, resposta DNS mista, redirecionamento revalidado, classificação IPv4/IPv6/NAT64/6to4); `NotionMediaImporterTest`; `LibraryIngestionServiceTest` (mídia no lugar, sem seções, relatório, sem URL); `ContentFileExtractionServiceTest` (assinatura × extensão) | 🟡 sem teste contra servidor HTTPS real de redirecionamento; Markdown com imagens externas ainda não é convertido em aviso (pendente) |
| AC-I5 | SVG ativo neutralizado em Chromium e WebKit **ou** recurso desabilitado | `SvgSanitizerTest` 6/6 (script, on*, foreignObject, style/@import, href externo, use/image, animate/set, url() externo, XXE, billion laughs, profundidade, quantidade, tamanho); `ContentMediaIT` SVG (re-montado, `image/svg+xml`, CSP `sandbox`, XXE 400); E2E `content-images` Chromium + WebKit (renderiza via `blob:`, nenhum script executa) | ✅ |
| AC-I6 | Mermaid local, sem CDN, `strict`, limites, fallback legível, sem mudança de CSP, carregado só quando há diagrama | `mermaid-source.test.ts` (diretivas/front-matter/`click` removidos, allowlist de tipos, limites, alt); E2E `content-diagrams` Chromium + WebKit (flowchart, classes e ER como imagem `blob:`, nenhum `<svg>` no DOM, fallback com código, tipo não suportado, sem seções novas, ampliação, nenhuma requisição externa, guard de CSP/console; material sem diagrama não baixa a biblioteca); build: biblioteca (~2,1 MB) só em chunks sob demanda | ✅ |
| AC-I7 | HTML estático por allowlist validada; conteúdo histórico não reativado | fixtures | ⬜ |
| AC-I8 | Pacote v2 com assets cifrados; v1 legível; isolamento por conta; paridade de renderização | E2E `offline-journeys` | ⬜ |
| AC-I9 | Ciclo pedagógico completo (12 passos) nas 7 superfícies | E2E Chromium + WebKit | ⬜ |
| AC-I10 | Backup + restauração de banco **e** mídia ensaiados; linhagem 0.13.0; contrato; template NO-GO | `rehearse-recovery.sh`, `test_*` | ⬜ |
| AC-I11 | Revisão independente sem P0/P1 abertos; CI 4/4 | relatório + Actions | ⬜ |
| AC-A4 | Aceite humano, merge, deploy, tag | — | ⛔ |
