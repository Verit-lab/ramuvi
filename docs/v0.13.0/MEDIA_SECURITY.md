# v0.13.0 — Mídia: decisões e modelo de ameaça

Decisões arquiteturais em **ADR-0081 (Proposto)**. Itens marcados **[HUMANO]** exigem aprovação antes de produção; a implementação em branch usa o padrão conservador indicado e não executa nada irreversível.

## 1. Decisões (I0 §7)

| # | Tema | Decisão proposta | Alternativas e por que não |
| --- | --- | --- | --- |
| 1 | Identificador lógico | `assetId` = UUID v4 aleatório emitido pelo backend; referência `ramuvi-asset:<uuid>`. O SHA-256 é só chave física de armazenamento e nunca aparece ao cliente. | Hash como id: permitiria testar existência de um arquivo conhecido (inferência entre usuários) e tornaria o hash uma credencial. |
| 2 | Associação a revisões/snapshots | **Derivada do corpo imutável.** Toda cópia congelada (estágio da Jornada, snapshot da Biblioteca, publicação da Arena, pacote offline) já contém o corpo; o asset pertence à revisão cujo corpo o referencia. Na gravação, o backend extrai as referências com o parser CommonMark (só destinos de imagem, nunca texto em código) e **recusa** ids inexistentes ou de outro proprietário. | Tabela `resource_revision_assets`: duplicaria informação já congelada nos corpos, exigiria preencher 4 caminhos de cópia (2 deles hoje fora do canonicalizador) e só seria necessária para exclusão protegida — que não existe nesta release. Fica registrada como evolução se o inventário (§8) ficar caro. |
| 3 | Armazenamento | Metadados em `content_assets` (PostgreSQL); bytes num volume persistente dedicado, caminho `sha256/ab/cd/<sha256>`; acesso sempre mediado pelo backend; interface mínima `put/open/exists` com uma implementação de filesystem. | BLOB no PostgreSQL (dumps crescem e o restore fica lento); MinIO (novo serviço, credenciais e upgrades sem necessidade comprovada); S3 gerenciado (custo e egress; adiado até haver múltiplos hosts — a migração é cópia por hash). |
| 4 | Política de acesso | Ler um asset exige ler, **naquele contexto**, uma cópia cujo corpo o referencia: professor (operador único, ADR-0053) · projetor/aluno ao vivo pela publicação ACTIVE do código da sessão · Jornada pelo mesmo `requireAccess` do capítulo (cabeçalho ou sessão OIDC) · Biblioteca compartilhada pelo token válido · Minha Biblioteca pela conta. Conhecer UUID, hash ou URL não basta. | URLs assinadas: exigiriam segredo, prazo e não revogam no prazo; o proxy reaproveita as decisões que já autorizam o corpo. |
| 5 | Limites de upload | Raster: 10 MiB, 8192 px por lado, 40 megapixels, 1 quadro (sem animação). **Implementado no I3** (`RasterImageProcessor`): formato pela assinatura, dimensões do cabeçalho antes de decodificar, decodificação completa e re-encode sem metadados; JPEG→JPEG (q 0,9, RGB), PNG→PNG, **WebP→PNG** (leitura via TwelveMonkeys `imageio-webp` 3.13.1, sem escritor WebP mantido); no máximo 2 decodificações simultâneas. SVG: 1 MiB, 5.000 elementos, profundidade 64. Requisição multipart: 12 MiB. Todos configuráveis (`app.media.*`). | Justificativa: fotos de celular ≤ 12 MP e capturas 4K (8,3 MP) cabem com folga; 40 MP decodificados em ARGB ≈ 160 MB, teto aceitável para a JVM de 1 instância. |
| 6 | Quotas | 2 GiB por proprietário e piso de 1 GiB livre no volume (upload recusado abaixo dele). Configuráveis. | Sem quota: exaustão de disco derruba também o PostgreSQL se compartilharem o disco da VPS. |
| 7 | Retenção **[HUMANO]** | Nenhum asset é apagado automaticamente na v0.13.0. Remover a imagem do rascunho não remove o asset (revisões antigas continuam válidas). A política de retenção/LGPD (prazo, pedido de exclusão, backups) é decisão pendente. | Coleta automática: irreversível e colide com snapshots, compartilhamentos e backups ainda não modelados. |
| 8 | Órfãos | Inventário em modo dry-run: lista assets sem referência em nenhum corpo (`learning_resources`, `journey_stages`, snapshots, publicações, `journey_overwrite_snapshots`) e arquivos sem linha. Só relatório. | — |
| 9 | Backup/restauração | Dump PostgreSQL **antes** da cópia dos arquivos. Como arquivos são imutáveis e nunca apagados, todo asset do dump existe na cópia posterior. Manifesto `sha256 tamanho` + verificação de hash na restauração. Cópia incremental por hash. Detalhes em `OPERATIONS.md`. | Snapshot de filesystem: depende do provedor da VPS. |
| 10 | Offline | Pacote offline v2 lista `{assetId, sha256, mimeType, sizeBytes}` e guarda os bytes cifrados com a mesma chave AES-GCM do pacote; v1 continua legível. Limite por pacote e checagem de `navigator.storage.estimate()`. | Cache do Service Worker: guardaria mídia em claro e fora do isolamento por conta. |
| 11 | Importação | **Implementado no I4** (`SafeMediaFetcher` sobre Reactor Netty — já presente e padrão dos `RestClient` — com `AddressResolverGroup` que só devolve endereços públicos; a conexão usa exatamente esses IPs; `NotionMediaImporter`; allowlist `APP_MEDIA_IMPORT_ALLOWED_HOSTS`, máx. 50 imagens por importação). Arquivos hospedados pelo Notion são baixados durante a ingestão por um cliente HTTP dedicado (allowlist de hosts, DNS resolvido e validado, sem redirecionamento para fora da allowlist, timeouts, limite de bytes, sem cookies/credenciais) e internalizados. URLs externas arbitrárias **não** são baixadas: o item vai para "requer revisão" com orientação de upload manual. Hosts extras só por configuração explícita. | Download livre de URL: SSRF sem política validada. |
| 12 | Modelo de ameaça | §2. | — |

### Resolução no cliente

`<img src>` não envia o cabeçalho `X-Study-Token` da Jornada. Todo leitor resolve `ramuvi-asset:` por `fetch` autenticado do contexto → `Blob` → `URL.createObjectURL` (já permitido por `img-src 'self' data: blob:`). O mesmo resolvedor atende o pacote offline (bytes decifrados → `Blob`). **A CSP não muda.**

### Respostas de mídia

`Content-Type` do formato validado · `X-Content-Type-Options: nosniff` · `Cache-Control: private, no-store` (revogação imediata; sem cache compartilhado entre contas) · `Content-Disposition: inline; filename="asset"` · `Cross-Origin-Resource-Policy: same-origin` · `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` (neutraliza SVG aberto diretamente).

## 2. Modelo de ameaça

| Ameaça | Vetor | Controle | Teste exigido |
| --- | --- | --- | --- |
| IDOR/BOLA | UUID de asset de outra turma/material | Autorização por contexto (decisão 4); resposta 404 idêntica para "não existe" e "não autorizado" | IT: aluno A × material de B; projetor de sessão encerrada; share revogado |
| Asset revogado | Publicação retirada, share revogado, matrícula encerrada | A checagem roda a cada requisição; `no-store` | IT por estado |
| Inclusão de asset alheio | Professor referencia UUID de outro proprietário | Gravação recusa referências inexistentes/alheias | Unit + IT |
| XSS via SVG | `<script>`, `on*`, `foreignObject`, `javascript:`, CSS `url()` | **Implementado no I5** (`SvgSanitizer`): documento **reconstruído** a partir de allowlist de elementos estáticos (sem `use`/`symbol`/`image`/`a`/`style`/animação) e atributos de apresentação, sem nenhum `href`, `url()` só `#id`; parser sem DTD/entidades externas/XInclude; limites 1 MiB, 5.000 elementos, profundidade 64. Rasterização descartada (perderia nitidez de diagramas). Exibição só via `<img>` de `blob:`; CSP `sandbox` na resposta | Fixtures maliciosas; E2E Chromium/WebKit sem execução |
| XXE / bilhão de risos | DTD, entidades externas | `disallow-doctype-decl`, sem resolução externa, limites de entidade | Fixture XXE |
| Polyglot / MIME spoofing | extensão ou `Content-Type` falsos | Detecção por assinatura + decodificação completa + **re-encode** (remove EXIF e bytes extras) | Fixture `.png` que é HTML/ZIP |
| Bomba de descompressão | PNG 1×1 que declara 100k×100k | Ler dimensões do cabeçalho antes de decodificar; limite de pixels | Fixture |
| Exaustão de disco/memória | uploads repetidos, imagens enormes | Quota, piso de disco livre, limite multipart, streaming para arquivo temporário | IT de quota |
| Path traversal | nome de arquivo, id | Nome do cliente nunca usado; caminho derivado de hex validado | Unit |
| SSRF | URL do Notion, redirecionamento, DNS rebinding, IPv6 | Allowlist + resolução única + checagem de todos os IPs (loopback, privados, link-local, CGNAT, multicast, metadata, ULA IPv6, IPv4-mapped) + conexão ao IP validado + redirecionamentos revalidados | Unit com resolvedor falso; IT com servidor local bloqueado |
| Vazamento de metadados | EXIF/GPS, nome original | Re-encode; nome original não persistido | Unit |
| Cache entre contas | dispositivo compartilhado | `no-store`; blobs só em memória da página; pacote offline cifrado por conta | E2E troca de conta |
| Mermaid DoS / XSS | diagrama gigante, `%%{init}%%`, links `click` | `securityLevel: "strict"`, `htmlLabels: false`, `maxTextSize`/`maxEdges`, diretivas `init` removidas, SVG gerado exibido como `<img>` de `blob:` (sem scripts nem rede) | Unit + E2E |
| HTML estático | `script`, `on*`, `style`, `iframe`, URLs | Allowlist na ingestão + `rehype-sanitize` no leitor | Fixtures |
| Concorrência | uploads simultâneos do mesmo arquivo | Escrita temporária + `ATOMIC_MOVE`; `insert … on conflict` | IT concorrente |
| Integridade | arquivo ausente/corrompido | Hash verificado na finalização, na restauração e no inventário; 404 controlado no leitor | IT + script |
