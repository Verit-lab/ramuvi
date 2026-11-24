# Ramuvi v0.12.6 — Rich Content & Media

Status: escopo aprovado; diagnóstico inicial concluído; implementação funcional pendente.
Baseline verificada localmente e no remoto main: a4fd02278747921324a9e454d17ef64596e7e81c (2026-11-24). Confirmar novamente antes de integrar. A versão do package.json observada é 0.12.3; não inferir versão em produção pela nomenclatura da release.

## Evidência inicial

- frontend/components/SafeMarkdown.tsx: img retorna null; skipHtml; links controlados; usado por Biblioteca, Jornada, draft, Arena e projetor.
- frontend/tests/markdown-hardening.test.ts: testes exigem explicitamente supressão de imagens e HTML; evoluir o contrato, não remover testes sem substituição.
- backend/src/main/java/br/com/arenadev/learning/presentation/MaterialPresentationSafetyPolicy.java: rejeita sintaxe de imagem Markdown fora de código; MaterialPublicationService aplica a barreira. next.config.ts desativa otimizador de imagem por segurança.
- frontend/components/LibraryWorkspace.tsx: navigateToContent muda viewMode para reading; ContentMapView desmonta. LibraryContentViews.tsx mantém expansão internamente e deriva anchors.
- docs/CONTENT_CANONICAL_MARKDOWN.md: leitura, estrutura e mapa são projeções da mesma revisão. ADR-0073 preserva permissões offline; ADR-0078 rege audiência da publicação ao vivo.
- Auditoria completa de armazenamento, CSP, importadores, cache offline e políticas de autorização ainda necessária.

## Fluxo de implementação

### I0 — Contratos e baseline (gate de entrada)
- Inventariar rotas, leitores, cache, CSP, autorização, quotas, volumes, backup e testes. Ler instruções/skills locais (architecture-evolution e práticas de segurança/UX), documentação Next instalada antes de tocar frontend; registrar baseline real e testes preexistentes.
- Definir ameaça, audiência, referências estáveis, limites mensuráveis de mídia/diagrama, recuperação e migração reversível. Não usar credenciais nos artefatos.
- Registrar ADR-0079 e atualizar contrato canônico quando implementar.
- Gate: evidências, contratos e plano de testes; nenhuma mudança de produção.

### I1 — Mind Map Explorer (independente de mídia)
- Reusar LibraryWorkspace, ContentMapView e AnchoredMarkdown. Separar seleção de âncora do modo de visualização; manter mapa montado no modo dividido, preservando estado. Painel leitura à esquerda, mapa à direita; divisão ajustável (teclado e ponteiro), fechar, maximizar e destacar nó ativo.
- Usar âncora canônica no leitor inteiro da revisão (sem recortar Markdown por regex); scroll/foco no contêiner correto, headings duplicados, leitura/estrutura continuam disponíveis. Não inventar zoom se o mapa não oferecer: validar necessidade e implementar se aprovado.
- Desktop usa largura disponível; mobile alterna mapa/leitura preservando seleção e expansão. Sem novas entidades, endpoints ou dependências salvo necessidade demonstrada.
- Gate: E2E de clique, troca de nó, destaque, expansão, redimensionamento, scroll, retorno ao mapa, teclado e viewport 320/390/768/1280px; teste de regressão do modo estrutura, conteúdo sem headings e mudança de material.

### I2 — Mídia gerenciada e Rich Markdown
- Contratos de ingestão, metadados, arquivo imutável, revisão, autorização e retenção; reusar infraestrutura existente; armazenamento persistente com backup. Validar tipo real, tamanho, resolução, limites por conta e arquivo; nomes não confiáveis nunca definem caminho. Atomicidade DB/arquivo e limpeza de órfãos respeitando snapshots.
- Upload, colagem, URL explícita (ingestão controlada), texto alternativo, legenda, visualização e erros. PNG/JPEG/WebP; SVG seguro por sanitização ou rasterização. Não liberar hotlink arbitrário, data:, file:, javascript: ou caminho fora do namespace.
- Se houver fetch de URL, proteger SSRF: HTTPS, resolução e IP validados, bloquear redes locais/reservadas e metadata, redirects revalidados, limites de tamanho/tempo, saída de rede restrita.
- SafeMarkdown aceita somente referências autorizadas; fallback visível; layout responsivo, ampliação acessível. Política de apresentação aceita apenas mídia da revisão/publicação, sem relaxar links ou conteúdo ativo.
- Gate: autorização cruzada, MIME spoofing, SVG ativo, XSS, SSRF, snapshot imutável, revogação/publicação, backup/restauração e upload/preview/read/projetor.

### I3 — Mermaid
- Code fence mermaid reconhecido pelo pipeline compartilhado; dependência local revisada e fixada, lazy load quando necessário; temas, acessibilidade, zoom, fallback textual por diagrama, limites de entrada/complexidade/tempo.
- Não executar scripts, links, callbacks, HTML labels inseguros nem carregar recursos externos.
- Gate: flowchart, classDiagram, sequenceDiagram, erDiagram, erro de sintaxe, diagrama hostil, offline e regressão de fences comuns.

### I4 — HTML estático seguro
- Permitir somente elementos semânticos/atributos estritamente necessários (por exemplo figure/figcaption e tabelas); sanitização estrutural e URLs sob a mesma política, sem scripts, eventos, iframe, object, embed, formulários, estilos arbitrários ou execução.
- Manter HTML de exemplo em code fences. Não ampliar permissões automaticamente para audiência pública.
- Gate: corpus XSS, links e imagens válidas, HTML malformado, exemplos de código e CSP.

### I5 — Importação e offline
- Notion: copiar mídia autorizada durante importação, revalidar origem, manter proveniência e diagnóstico; Markdown: preservar links/imagens e agrupamento de capítulos; informar arquivos relativos não resolvidos. Importação idempotente e rollback parcial definido.
- Manifesto offline por revisão, com recursos e integridade; download atômico ou status incompleto explícito, quota/falha de rede, atualização e remoção; cache segregado por conta e política. Preservar bloqueio de capítulos; não cachear projeção pública nem ampliar permissões.
- Gate: importação com imagens e URLs expiradas, mídia indisponível, modo avião/reabertura, atualização de revisão, logout/remoção, autorização e rollback.

### I6 — Homologação e release
- Testes unitários/integração backend, frontend lint/typecheck/test/build e Playwright Chromium/WebKit; testes reais Safari/iOS/Android e projetor; checklist de segurança, acessibilidade, desempenho e restauração. Corpus de Git e GitHub como material de referência com imagens, Mermaid, HTML estático e mapa.
- Verificar status real de CI por SHA, release metadata, migrações e backup da VPS. Release e deploy somente após aceite explícito; manter rollback da aplicação e dados documentado.

## Sequência e integração

I0 -> I1 (independente) e I2 -> I3 -> I4 -> I5 -> I6. PRs pequenos e revisáveis, com testes e relatório de evidências por incremento. Branch de trabalho isolada; main e produção preservadas. Não implementar HTML interativo/JS, editor de mapas independente, geração de mapas por IA, S3 obrigatório ou reestruturação geral de jornadas nesta release.

## Definição de pronto

Todos os gates aprovados, sem regressões em conteúdo existente, permissões, snapshots, leitura, projetor e jornadas offline; documentação/ADR/contrato consistentes; falhas conhecidas e limites operacionais registrados. Sem alegar homologação, CI ou deploy sem evidência.
