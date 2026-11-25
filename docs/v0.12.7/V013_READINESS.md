# v0.13.0 Rich Content & Media — Readiness

**Estado:** especificação de entrada para a v0.13.0. **Nada aqui está implementado.** Nenhuma dependência de mídia, Mermaid, armazenamento ou endpoint foi adicionada na v0.12.7.
Base: código em `integration/v0127-architecture-quality`; fatos marcados **[F]**, propostas **[P]**.

## 1. Respostas às questões de entrada

| # | Questão | Resposta |
| --- | --- | --- |
| 1 | Contrato canônico atual | **[F]** `docs/CONTENT_CANONICAL_MARKDOWN.md` + `content/ContentCanonicalizer` (`arena-outline-v1`): Markdown GFM; H1–H6 viram `outline` com âncoras determinísticas; formatos `MARKDOWN`, `PLAIN_TEXT`, `LINK`. HTML bruto e imagens são **descartados** na renderização (`SafeMarkdown`: `skipHtml`, `img → null`). |
| 2 | Como Biblioteca e Jornada referenciam materiais | **[F]** Ambas apontam para `learning_resources(id)`: Jornada via `journey_stages.learning_resource_id` (`on delete set null`); Biblioteca pessoal/compartilhada via `learning_resource_snapshots` (V73) e `student_library_items`. A Arena publica cópia congelada em `arena_material_publications` (V57). |
| 3 | Revisões e snapshots | **[F]** `LearningResource.revision` só avança quando o conteúdo materializado muda (metadados não). Snapshots imutáveis: `learning_resource_snapshots` (`revision` + `content_sha256`, único por fonte/revisão/hash), `arena_material_publications.snapshot_body` + `outline_json` + `parser_version`, `journey_overwrite_snapshots` (JSONB antes de sobrescrever). Rascunho ≠ publicado: o aluno lê sempre um snapshot/publicação. |
| 4 | Onde a renderização está duplicada | **[F]** Todas as telas React usam `SafeMarkdown`. Duplicados: política de URL (**consolidada** em `lib/content-links.ts` na v0.12.7, exceto Arena https-only e offline); geração de âncora (backend × `LibraryContentViews.AnchoredMarkdown`, regras diferentes); normalização de título (4 cópias); proteção de cópia (2 cópias idênticas + offline diferente); **renderizador offline próprio** em `public/offline-journeys.js` (sem tabelas, links ou H5/H6). |
| 5 | Imagens sem caminhos físicos | **[P]** Referência lógica no Markdown: `![alt](ramuvi-asset:<assetId>)`. O renderizador resolve `assetId` → URL assinada/autorizada no contexto (Biblioteca, Jornada, Teach, Learn, Projetor, offline). Nunca caminho de disco nem URL externa persistida. Esquema desconhecido ⇒ não renderiza (mesma postura de `safeContentHref`). |
| 6 | Recursos associados a uma revisão publicada | **[P]** Tabela `content_assets` (id, sha256, mime, bytes, dimensões, owner) + associação `resource_revision_assets(resource_id, revision, asset_id)`. Snapshot/publicação herda a lista congelada da revisão; asset é imutável e endereçado por hash (deduplicação). Remover do rascunho não apaga de revisões publicadas. |
| 7 | Autorização e compartilhamento | **[P]** Acesso ao asset = acesso ao snapshot que o referencia (mesma decisão que já autoriza o corpo: matrícula ativa, link de compartilhamento V73, sessão da Arena). Sem URL pública permanente; tokens curtos ou proxy do backend com `Cache-Control: private`. |
| 8 | Mídia nos pacotes offline | **[P]** Pacote offline passa a listar assets (hash, bytes) cifrados com a mesma chave do pacote (AES-GCM). Limite por pacote e verificação de `navigator.storage.estimate()` antes do download; `schemaVersion` do pacote sobe para 2 com leitura retrocompatível do 1. |
| 9 | Importação do Notion (URLs temporárias) | **[P]** Durante a ingestão, baixar imediatamente cada `file.url` (expira ~1 h) pelo backend, validar e internalizar como asset; o Markdown canônico guarda só `ramuvi-asset:`. Falha de download = item marcado para revisão humana, nunca link quebrado silencioso. |
| 10 | XSS, SSRF, uploads maliciosos, SVG ativo | **[P]** Upload: allowlist PNG/JPEG/WebP/SVG por *magic bytes*, limites de bytes e pixels, re-encode de raster (remove EXIF/polyglots). SVG: sanitizar (sem `script`, `foreignObject`, handlers `on*`, `href` externo, CSS `url()`), servir com `Content-Type: image/svg+xml`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'` e `Content-Disposition` adequado, ou rasterizar. Importação por URL: só domínios do provedor (Notion/S3 da Notion), sem redirecionamento para rede privada (bloquear RFC1918, loopback, link-local, metadata), timeout e tamanho máximo. **Não enfraquecer a CSP do app** (`script-src` atual já inclui `'unsafe-inline'` — não ampliar). |
| 11 | Backups consistentes de banco + arquivos | **[P]** Assets imutáveis por hash: backup = dump PostgreSQL + cópia incremental do store por hash; consistência garantida porque o banco só referencia hashes já gravados (gravar arquivo → depois a linha). Restauração verifica que todo `content_assets.sha256` existe no store; órfãos do store podem ser coletados depois. Estender `verify-backup.sh`/`rehearse-recovery.sh`. |
| 12 | Novos renderizadores no projetor | **[F]** Projetor usa `ProjectedMaterialReader` → `SafePresentationBody` → `SafeMarkdown linkMode="disabled"`. **[P]** Imagem/figura/Mermaid entram como componentes do `SafeMarkdown` (override de `img`/`code[lang=mermaid]`), herdados por todos os leitores; o projetor só ajusta escala via CSS próprio. |
| 13 | Âncoras de sincronização | **[F]** Projetor/aluno sincronizam por posição do N-ésimo heading + conferência do texto (`lib/material-section-sync.ts`); Biblioteca usa ids gerados no frontend; backend gera `outline.anchor` com regra diferente. **[P]** Pré-requisito da v0.13: **uma** função de slug canônica (backend é a fonte; frontend consome `outline.anchor` em vez de recalcular) e teste de paridade com fixtures (acentos, links em heading, repetidos, setext). Figuras/diagramas **não** podem criar headings. |
| 14 | Navegação do Mind Map Explorer | **[F]** O `outline` já é "outra projeção do mesmo outline" (doc canônico). **[P]** O Mind Map deve ler o `outline_json` congelado da publicação/snapshot — nunca reparsear Markdown no cliente — e usar as mesmas âncoras do item 13. |

## 2. Armazenamento — comparação conceitual

| Opção | Custo | Complexidade | Durabilidade / backup | Autorização | VPS atual |
| --- | --- | --- | --- | --- | --- |
| Volume local persistente (filesystem, por hash) | Nenhum adicional | Baixa | Depende do backup da VPS; incremental simples por hash | Proxy pelo backend | **Adequado para o piloto** |
| BLOB no PostgreSQL | Nenhum | Baixa | Backup único e consistente, mas dumps crescem muito | Natural | Viável só para poucos MB por recurso |
| MinIO na própria VPS | Nenhum (CPU/RAM) | Média (novo serviço, credenciais, upgrades) | Igual ao volume local se na mesma máquina | URLs pré-assinadas | Não justificado ainda |
| S3 ou compatível gerenciado | Variável por GB/egress | Média | Alta, versionamento/replicação | URLs pré-assinadas | Quando houver crescimento ou múltiplos hosts |

**[P] Recomendação:** metadados no PostgreSQL + bytes em volume local endereçado por hash, atrás de uma interface mínima `put/get/exists` **somente quando** o primeiro upload for implementado (não criar a abstração antes). Migrar para S3 compatível quando volume ou topologia exigirem; o endereçamento por hash torna a migração uma cópia.

## 3. Mermaid e HTML

- **Mermaid [P]:** renderizar no cliente com `securityLevel: "strict"`, sem `htmlLabels`, a partir de bloco ` ```mermaid `; limites de tamanho do código e de nós/arestas; erro de sintaxe ⇒ mostrar o código como bloco legível, nunca quebrar o leitor; tema derivado dos tokens; `aria-label`/descrição textual obrigatória; ampliação em diálogo; offline exige a biblioteca no cache do SW (empacotada, nunca CDN). Avaliar pré-renderização SVG no backend para projetor/offline.
- **HTML estático sanitizado [P]:** subconjunto declarado (tabelas complexas, `details/summary`, `figure/figcaption`, `sup/sub`) via sanitizador com allowlist no **momento da ingestão**, persistido já sanitizado; nenhum atributo `style`, `on*`, `iframe`, `form`, `script`.
- **HTML/JS interativo:** **fora** da v0.13.0; reservado à v0.13.2 com isolamento próprio (iframe `sandbox` em origem separada). Não relaxar CSP para antecipar.

## 4. Dependências

| Dependência | Estado |
| --- | --- |
| Política de URL única nos leitores React | **Resolvida** (v0.12.7, `lib/content-links.ts`, testada) |
| Projetor com contrato público por agregados para interações | **Resolvida** (R-1; padrão reutilizável) |
| Identidade de build/versão observável | **Resolvida** (ADR-0079) |
| Âncoras: uma regra canônica backend↔frontend | **Pendente — primeiro incremento recomendado** |
| Leitor offline com paridade de renderização | **Pendente** (hoje renderizador próprio, sem tabelas/links) |
| Normalização de título única (4 cópias) | **Pendente** |
| Decisão de armazenamento e política de retenção/LGPD de mídia | **Pendente — decisão humana** |
| Revisão das PRs Dependabot major (Tika 4, ESLint 10) antes de adicionar parsers de mídia | **Pendente** |

## 5. Primeiros incrementos recomendados da v0.13.0

1. Contrato de âncoras único + teste de paridade (sem mudar UX).
2. `content_assets` + associação por revisão (migration aditiva, ADR), sem UI.
3. Upload de raster (PNG/JPEG/WebP) com re-encode, servido por proxy autorizado; `img` em `SafeMarkdown` só para `ramuvi-asset:`.
4. Internalização de imagens na ingestão do Notion.
5. SVG sanitizado; depois Mermaid; por último pacote offline v2.

## 6. Riscos de segurança a acompanhar

SVG ativo e polyglots; SSRF na importação; vazamento de assets via URL compartilhável sem expiração; crescimento do backup; quota do navegador para offline com mídia; slug divergente quebrando sincronização do projetor.
