# v0.13.0 — Estado da candidata e checkpoint

**Parecer técnico:** GO_CONDITIONAL (ver §Parecer final). Merge, tag `v0.13.0-rc.1`, deploy e volumes de produção: **não autorizados** (A4).

## Checkpoint

```text
Release:        v0.13.0 Rich Content & Media
Incremento:     I0–I11 concluídos (fechamento técnico); pendências humanas abaixo
Branch:         integration/v0130-rich-content-media (base origin/main fe5728c)
Último commit:  ver git log
Implementações: I0 (docs + ADR-0080/0081); I1 (outline v2, âncoras canônicas nos leitores)
Testes:         ver "Evidências por incremento"
Bloqueios:      nenhum técnico
Riscos:         ver MEDIA_SECURITY.md §2
Decisões pendentes (humanas): retenção/LGPD de mídia; volume de produção; aceite ADR-0079/0080/0081/0082/0083
Próxima ação:   aceite humano (ADR-0079..0083, retenção/LGPD, volume de produção), homologação em dispositivos físicos, CI verde no SHA final, autorização A4 para merge/tag/deploy
```

## Baseline

| Item | Valor |
| --- | --- |
| main | `fe5728c` (PR #180) |
| CI main | run `45531289293` — **4/4 ✅** |
| Schema | V75 |

## Evidências por incremento

### I1 — âncoras canônicas (commit `7d5a530` + E2E)

| Verificação | Resultado |
| --- | --- |
| Backend unit (`mvn verify`) | 256/256 (baseline 234 + 22 paridade) |
| Backend IT (PostgreSQL real, Testcontainers) | 271 executados; 1 falha esperada — `LearningResourceHttpIT` fixava `arena-outline-v1` — asserção atualizada para o contrato versionado v2; 5 ITs de conteúdo reexecutados 20/20 ✅ |
| Frontend unit | 597/597 (baseline 551 + 46) |
| typecheck · lint · format · build · audit | ✅ · 0 erros / 91 avisos (= baseline) · ✅ · ✅ · 0 vulnerabilidades |
| E2E Chromium (seleção da CI, stack Compose isolado) | 197 ✅, 2 ignorados (= baseline) |
| E2E WebKit (seleção da CI) | 22 ✅ (= baseline) |
| E2E novo `content-anchors.spec.ts` | Chromium 2/2, WebKit 2/2 |
| Outline do mock E2E = saída real do canonicalizador | conferido via jshell |

Não executado: `mvn verify` completo após a correção da asserção (será executado pela CI); E2E WebKit completo (só a seleção da CI).

### I2 — domínio e armazenamento de mídia (local, não publicado)

V76 `content_assets`; `MediaStore` (hash, temporário + fsync + ATOMIC_MOVE, somente leitura); `ContentAssetService` (dedup por proprietário, quota com lock consultivo, piso de disco, linha só após hash verificado, validação de referências na gravação, entrega contextual com 404 uniforme e cabeçalhos seguros); endpoints: professor, projetor, Jornada (dispositivo e OIDC), compartilhamento (sem contar visualização), Minha Biblioteca; política de publicação aceita só `ramuvi-asset:`; volume `media_data` no Compose/Dockerfile; artefatos 0.13.0, herdeira registrada, contrato v0.13.0, template NO-GO (40 gates), ramo V76 na CI.

| Verificação | Resultado |
| --- | --- |
| Unit (MediaStore, referências, política, paridade, controller) | ✅ |
| IT `ContentMediaIT` 7/7 + MaterialPublicationIT 9 + LibraryShareHttpIT 11 + LearningResourceHttpIT 5 | ✅ |
| `verify-v0.13.0-contract.sh` | ver commit |
| Pendente | `mvn verify` completo, testes Python de release, `release-gate.sh`, E2E |

### I2 (fechamento) e I3 — imagens raster e autoria

| Verificação | Resultado |
| --- | --- |
| Backend unit | 260/260 + `RasterImageProcessorTest` 6/6 |
| Backend IT | 279 ✅ após atualizar `SecurityAndMigrationIT` para V76 (lista de migrations e tabela `content_assets`); `ContentMediaIT` 8/8; `LibraryShareHttpIT` 12/12 |
| Scripts de release | 60/60 (54 + lineage v0.13.0 + readiness v0.13.0) · `verify-v0.13.0-contract.sh` ✅ |
| Frontend unit · typecheck · lint · format · build · audit | 601/601 · ✅ · 0 erros / 91 avisos (= baseline) · ✅ · ✅ · 0 |
| E2E Chromium (seleção CI, stack isolado com I2+I3) | 200 ✅, 2 ignorados (197 baseline + 3 novos); 1 falha do teste novo por seletor ambíguo, corrigido e reexecutado ✅ |
| E2E WebKit (seleção CI) | 22/22 |
| E2E `content-images.spec.ts` | Chromium 2/2, WebKit 2/2 (inclui carregamento sob demanda no celular) |
| Volume de mídia no container | dono `arena` (não root) |

### I4 — importação com mídia e SSRF

| Verificação | Resultado |
| --- | --- |
| `SafeMediaFetcherTest` | 5/5 — nenhum endereço interno alcançado; DNS consultado uma vez por tentativa |
| `NotionMediaImporterTest` · `LibraryIngestionServiceTest` · `NotionSourceAdapterTest` | ✅ |
| `ContentFileExtractionServiceTest` (assinatura) | ✅ (PDF/DOCX/PPTX reais continuam aceitos) |
| Frontend (relatório na prévia) | 601/601 · lint 91 avisos (= baseline) · typecheck ✅ |
| Backend completo (`mvn verify`) | unit 276/276 · IT 280/280 |

CI oficial da PR #181 no `fd1ec5c` (I0–I3): **4/4 ✅**. A execução anterior (`45535353040`) falhou por HTTP 429 do Maven Central ao baixar o POM pai — infraestrutura, não código.

Cliente HTTP: a primeira versão usou `httpclient5`, mas o Spring 7 (`DefaultRestClientBuilder`) passaria a escolher HttpComponents para **todos** os `RestClient` e para o cliente OIDC do Spring Security. Revertido: o importador usa Reactor Netty, que já era a fábrica padrão (via `azure-identity`), com `AddressResolverGroup` próprio. Nenhum cliente existente mudou.

Decisões: rascunhos de Jornada via Notion não internalizam mídia (marcador visível orienta a importar pela Biblioteca). Imagens sem legenda são importadas como **REVIEW** (alt provisório a revisar). URLs nunca entram no corpo nem no relatório.

### I5 — SVG seguro

| Verificação | Resultado |
| --- | --- |
| `SvgSanitizerTest` | 6/6 |
| `ContentMediaIT` | 9/9 (inclui upload SVG hostil re-montado, CSP `sandbox`, XXE recusado) |
| E2E `content-images` + `content-anchors` | Chromium 5/5 · WebKit 5/5 |
| Contrato v0.13.0 | invariantes de parser XML endurecido, allowlist sem elementos ativos, download com IP fixado, ausência de `httpclient5` |
| Frontend unit | 601/601 |
| Backend completo (`mvn verify`) | unit 282/282 · IT 281/281 — uma primeira execução teve 3 falhas por **contaminação de ambiente do próprio operador** (variáveis do stack E2E exportadas no mesmo shell: `APP_STUDY_LIVE_DEVICE_CLAIM_STUDY_ENABLED=true`, origens :13000); reexecutadas em ambiente limpo: 24/24 |

### I6 — Mermaid

| Verificação | Resultado |
| --- | --- |
| Frontend unit · lint · typecheck · build | 605/605 · 91 avisos (= baseline) · ✅ · ✅ |
| E2E `content-diagrams` + `content-images` | Chromium 5/5 · WebKit 5/5 |
| E2E regressão (seleção CI + v0.13) | Chromium 203 ✅ / 2 ignorados (197 baseline intactos) · WebKit 28 ✅ |
| Bundle | Mermaid e dependências (~2,1 MB) apenas em chunks sob demanda; nenhum chunk da biblioteca baixado para material sem diagrama (verificado no E2E) |

**Defeito encontrado e corrigido pelo E2E:** os overrides `img`/`pre` do `SafeMarkdown` eram funções inline e o React **remontava** imagens/diagramas a cada nova renderização do leitor (ex.: rolagem do projetor), perdendo o estado (afetava também as imagens do I3). Agora são componentes estáveis que leem o resolvedor por contexto; `markdown-hardening.test.ts` impede regressão.

### I7 — HTML estático (ADR-0082)

| Verificação | Resultado |
| --- | --- |
| `HtmlStaticPolicyTest` · `html-static-policy.test.ts` | 4/4 · 4/4 |
| Frontend unit · lint | 609/609 · 91 avisos (= baseline) |
| E2E conteúdo (HTML estático + imagens + diagramas) | Chromium 7/7 · WebKit 7/7 |
| Regressão E2E local | Chromium 206 ✅ / 2 ignorados (197 baseline + 9 v0.13) · WebKit 31/31 |
| Backend completo (ambiente limpo) | unit 286/286 · IT 281/281 |

Decisão: opt-in por bloco ` ```html-static ` em vez de novo `format` (evita migration destrutiva de constraints) e sem reescrever o corpo (recusa com motivo).

### CI — instabilidades registradas (não suprimidas)

| Run | Job | Causa | Tratamento |
| --- | --- | --- | --- |
| `45535353040` | Backend | HTTP 429 do Maven Central (POM pai) | infraestrutura; runs seguintes ✅ |
| `45669982238` (1ª) | v0.12.2 isolado | HTTP 429 do Maven Central no build Docker | infraestrutura; reexecutado |
| `45669982238` (2ª) | v0.12.2 isolado — WebKit `I1 — central da turma` | console "WebSocket is closed before the connection is established" na 1ª tentativa; **passou no retry** (flaky; `failOnFlakyTests` reprova) | **preexistente e sem relação com v0.13** (WebSocket/central da turma não alterados). Não adicionado ao ruído permitido do guard. Pendência: investigar fechamento de socket em CONNECTING no desmontar (P3) |

### I8 — offline com conteúdo rico (ADR-0083)

Decisão: o leitor offline passou a ser a página estática `/learn/offline` com o **mesmo** `SafeMarkdown` (fim do segundo renderizador, F-09); `lib/offline-store.ts` mantém banco, PBKDF2/AES-GCM e pacotes v1; pacote v2 lista mídia de capítulos liberados (teto 50 MB), baixada pelo endpoint autorizado e cifrada com a mesma chave; linha do pacote gravada por último; Service Worker pré-armazena a página e seus chunks; diagramas são renderizados uma vez online para cachear os chunks por tipo; lista filtrada pela conta conectada (F-10).

| Verificação | Resultado |
| --- | --- |
| `offline-store.test.ts` · `pwa*.test.ts` | ✅ · ✅ (asserções atualizadas para a nova rota e versão do SW) |
| `JourneyCoreIT` | 28/28 (pacote v2) |
| Frontend unit · lint · build | 614/614 · 91 avisos · `/learn/offline` estática (○) |
| E2E `offline-journeys` | Chromium 6 ✅ / 1 ignorado · WebKit 3 ✅ / 4 ignorados (Chromium-only preexistentes + v2: mocks sob SW no WebKit) |
| E2E regressão (seleção CI + v0.13 + WebKit:) | Chromium 207 ✅ / 2 ignorados · WebKit 31 ✅ (antes da última correção de asserção; spec offline reexecutado à parte) |
| Backend completo (ambiente limpo) | unit 286/286 · IT 281/281 |
| CI `a945ee5` (I7) | 4/4 ✅ após reexecução (falha anterior: HTTP 429 Maven Central) |

**Preexistente (verificado na baseline `fe5728c`):** `pwa-upgrade-recovery.spec.ts` — "PWA instala shell seguro…" e "PWA atualiza controlador…" falham no WebKit com "WebKit encountered an internal error" ao navegar offline; por isso não fazem parte da seleção WebKit da CI. Não é regressão da v0.13.

### Anomalia de histórico (registrada, não reescrita)

O commit `ce792f8` (`ci(build)`) contém, por engano de staging, a remoção de `frontend/public/offline-journeys.js` e `.css`, que pertencem ao I8 (`ec88ea5`). O estado final está correto, mas `ce792f8` isolado não é autocontido (o SW daquele ponto ainda referencia os arquivos). Corrigir exigiria reescrever histórico publicado (force push, não autorizado). **Recomendação:** merge por squash da PR #181, ou aceitar a anomalia registrada.

### I9 — integração entre ambientes

| Verificação | Resultado |
| --- | --- |
| E2E `content-cross-surface` | Chromium ✅ · WebKit ✅ (Biblioteca → Jornada → Learn por dispositivo → Arena → Projetor; seção sincronizada; mídia fora de contexto 404; nova revisão vs. publicação congelada) |
| Defeito encontrado e corrigido | SVG com apenas `viewBox` rendia caixa 0×0 (imagem invisível). `SvgSanitizer` agora grava `width/height` do `viewBox`; `content-images` passou a verificar a caixa visível |
| Regressão E2E (seleção CI + v0.13 + WebKit:) | Chromium 208 ✅ / 2 ignorados · WebKit 33 ✅ / 1 ignorado |
| Backend (ambiente limpo) | unit 286/286 · IT 281/281 |
| Não coberto em E2E | offline real com OIDC, Quiz e retomada no mesmo cenário (homologação humana) |

### I10 — operação de mídia e governança

| Verificação | Resultado |
| --- | --- |
| `test_media_backup.py` + testes de release | 64/64 |
| Contrato v0.13.0 | ✅ (mídia/offline/backup); contrato v0.12.1 aceita o leitor novo **somente** para a herdeira registrada (ADR-0079) |
| **Ensaio real em stack isolado** | dump + backup de mídia → `VERIFY_DB_OK`, `MEDIA_BACKUP_OK objects=1 referenced=1`, inventário limpo → volume e banco apagados → restauração → asset HTTP 200 com **bytes idênticos**, inventário limpo |
| CI `bb256c2` | ❌ falhou no contrato histórico v0.12.1 (leitor offline movido no I8). **Falha de processo minha:** o contrato não foi executado antes do push do I8. Corrigido neste incremento |

### I11 — revisão independente (subagente em contexto separado, somente leitura)

Veredito do revisor: **GO_CONDITIONAL**, sem P0 e sem falha de segurança explorável. Respostas às 19 questões registradas no relatório do revisor (resumo: conteúdo canônico; âncoras históricas preservadas; assets imutáveis; autorização contextual por corpo autorizado; sem acesso entre turmas/capítulos; URLs temporárias internalizadas; SSRF bloqueado com IP fixado; SVG e HTML sem conteúdo ativo; Mermaid sem relaxar CSP; offline isolado e cifrado; projetor só com a publicação ativa; imagens não alteram a sincronização; abstrações mínimas; gates coerentes; sem antecipação relevante).

| ID | Sev. | Achado | Tratamento |
| --- | --- | --- | --- |
| P1-1 | P1 | Rotina agendada `backup-offsite.sh` não incluía mídia; tar de mídia sem cifragem | **Corrigido:** mídia (após o dump) cifrada com `age`, enviada e verificada lendo os bytes remotos; sem `.tar` em claro; rotação cobre mídia; teste `test_offsite_also_ships_encrypted_media_and_keeps_no_plaintext_tar` |
| P2-1 | P2 | Download offline interrompido deixava mídia cifrada com outra chave, reaproveitada depois | **Corrigido:** `deleteMediaOf(localKey)` antes de gravar a mídia |
| P2-2 | P2 | Rollback deixa o leitor v0.12.7 sem acesso aos pacotes (IndexedDB v2) | **Documentado** em `OPERATIONS.md` §5.6 (sem perda; orientação antes de rollback) |
| P2-3 | P2 | Texto Windows-1252/UTF-16 recusado | **Corrigido:** sem exigência de UTF-8 estrito (só recusa NUL fora de BOM UTF-16) e nome do arquivo passado ao Tika — Windows-1252 também falhava **na baseline** (Tika sem nome); testes novos |
| P3-1 | P3 | `UUID.fromString` leniente nas referências | **Corrigido:** regex de UUID canônico |
| P3-2 | P3 | Legenda do Notion podia injetar estrutura no título | **Corrigido:** `inert()` no alt e no título |
| P3-3..P3-9 | P3 | Timeout/worker do Mermaid; placeholder sem dimensões reais; lacunas IPv6 (64:ff9b:1::/48, Teredo) e host S3 genérico na allowlist; memória de PNG 16 bits; hash não reverificado ao servir; mídia offline sem AAD e órfãos de prévia do Notion; leitores de corpo inteiro não segmentam `<aside>` | **Backlog** (riscos residuais, abaixo) |

## Parecer final

**Fechamento técnico: GO_CONDITIONAL.** CI oficial **4/4 ✅ no SHA `7de154f`** (run `45716412065`); o SHA anterior `a1cb520` (I0–I10) também passou 4/4 (run `45714303811`).

Evidência após as correções da I11: backend unit 288/288 · IT 281/281 (ambiente limpo) · frontend 614/614 · lint 91 avisos (= baseline) · testes de release 65/65 · contrato v0.13.0 ✅ · E2E (offline, entre superfícies, imagens, HTML estático, diagramas) Chromium 14 ✅ / 1 ignorado · WebKit 11 ✅ / 4 ignorados (Chromium-only conhecidos).

| Dimensão | Estado |
| --- | --- |
| Fechamento técnico | GO_CONDITIONAL |
| Aceite humano | **pendente** — ADR-0079/0080/0081/0082/0083; política de retenção/LGPD de mídia; homologação física (iPhone/Android offline, dois projetores, WCAG manual, zoom 200%) |
| Autorização de merge | **não concedida** (A4) — recomendação: merge por squash (anomalia `ce792f8`) |
| Autorização de deploy | **não concedida** (A4) — exige criação do volume `media_data` em produção e backup com mídia |
| Publicação formal (tag `v0.13.0-rc.1` / estável) | **não executada** — template de aceite v0.13.0 permanece NO-GO |

### Riscos residuais

- P3 da revisão (acima); monitoramento de disco do volume não implementado; `rehearse-recovery.sh` não automatiza mídia (ensaio manual registrado); flaky WebKit preexistente (`I1 — central da turma`, WebSocket); `pwa-upgrade-recovery` falha no WebKit desde a baseline; E2E v2 offline só em Chromium (limitação do runner com SW no WebKit); quiz e retomada no mesmo cenário rico e offline real com OIDC dependem de homologação humana.

### Preparação das próximas releases

- **v0.13.1 Mind Map Explorer:** reutilizar `outline_json` congelado + âncoras v2 (`CONTENT_SPEC.md` §5); snapshots da Biblioteca não guardam outline — derivar do corpo congelado com o parser registrado.
- **v0.13.2 Interactive Learning:** HTML/JS interativo exige origem isolada + iframe `sandbox`; a CSP atual (`frame-src 'none'`) e o bloco `html-static` não devem ser relaxados para isso.
- **v0.14 Redesign:** placeholder com dimensões reais, tema dos diagramas, editor com barra de ações consolidada.
