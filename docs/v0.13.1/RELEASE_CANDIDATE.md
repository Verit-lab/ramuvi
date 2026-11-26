# v0.13.1 — Estado da candidata e checkpoint

**Parecer técnico:** **GO_CONDITIONAL** (§Parecer). **A4 autorizado** pelo responsável em 2026-11-26 (merge, limpeza de branches, backup, migration, deploy e prerelease `v0.13.1-rc.1`); execução registrada em §Fechamento.

## Checkpoint

```text
Release:        v0.13.1 Content Explorer & Reuse — integrada na main e publicada como prerelease
Main:           2f4fe6e (merge commit da PR #182; conteúdo idêntico à candidata 469f2cc)
CI:             candidata 469f2cc run 45847911539 4/4 ✅ · pós-merge 2f4fe6e run 45850539407 4/4 ✅
Tag/Release:    v0.13.1-rc.1 (anotada, em 2f4fe6e) · GitHub prerelease
Decisões:       ADR-0079..0084 aceitas; retenção aprovada sem exclusão automática; A4 autorizado
Produção:       observada em 2026-11-26 16:02 UTC com backend e frontend 0.13.1 / 2f4fe6e — deploy executado FORA desta sessão (sem acesso SSH aqui)
Não verificado: backup pré/pós-deploy, volume media_data, Flyway V76 no banco, validação funcional autenticada (exigem acesso à VPS/credenciais)
Próxima ação:   operador confirma na VPS: flyway=76, volume media_data (dono arena), backup banco+mídia verificado, media-capacity.sh
```

## Baseline × final

| Verificação | Baseline (`a9a44a0`) | Final (`9fd3817`) |
| --- | --- | --- |
| Backend unit | 288 | **295/295** (ambiente limpo, `9fd3817`) |
| Backend IT (PostgreSQL real) | 281 | **286/286** (completo em `947c810`); após a revisão, ITs afetados `LibraryJourneyCreationIT` + `ContentIngestionMaterializationIT` + `JourneyLibraryExportIT` **9/9** em `9fd3817`; completo também na CI |
| Frontend unit | 614 | **627/627** |
| Lint | 0 erros / 91 avisos | **0 / 91** (nenhum aviso novo) |
| Typecheck · format · build · `npm audit --omit=dev` | ✅ | ✅ · ✅ · ✅ (`/learn/offline` estática) · **0 vulnerabilidades** |
| Scripts de release | 65 | **74/74** |
| Contrato | v0.13.0 ✅ | **v0.13.1 ✅** (cadeia completa como herdeira); v0.13.0 sozinho falha fechado com artefatos 0.13.1 |
| Template de aceite | NO-GO | v0.13.0 e **v0.13.1 NO-GO** válidos |
| E2E Chromium (seleção da CI) | 208 ✅ / 2 ign. (RC v0.13.0) | **212 ✅ / 2 ign.** (+4 `content-explorer-reuse`) |
| E2E WebKit (seleção da CI + `v0.13`) | 33 ✅ / 1 ign. | **36 ✅ / 1 ign.** |
| E2E v0.12.2 isolado (Chromium + WebKit) | ✅ | **16/16** (SHA `ad09198`; mudanças posteriores não tocam esse fluxo) |
| Ensaio de recuperação (stack efêmero) | só banco | **`RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=76 DATA_SYNTHETIC_RESTORED=1 MEDIA_SYNTHETIC_RESTORED=1`** |
| Build identity (stack isolado) | — | `/api/health/ready` → `version=0.13.1`, `buildSha=9fd3817…` |

Ambiente E2E: Compose isolado `ramuvi-v0131` (portas 13131/18131/55131), imagem Playwright `v1.62.1-noble`, somente dados sintéticos; nenhuma VPS tocada.

**Incidente de ambiente (registrado, não suprimido):** a primeira regressão Chromium rodou com `APP_CLASSROOM_HUB_ENABLED`/`APP_LIBRARY_SHARING_ENABLED` ligados (flags do job v0.12.2, não do job principal) e falhou em fluxos da Arena ("Continuar Arena" ausente). Com a configuração exata da CI os mesmos testes passaram; a regressão completa acima foi refeita assim.

## Defeitos encontrados pelos próprios testes e corrigidos

| Origem | Defeito | Correção |
| --- | --- | --- |
| E2E WebKit (novo) | Imagens preguiçosas acima da seção cresciam depois da rolagem e o painel "passava" do título | Seção fixada por `ResizeObserver` até o usuário rolar (`ad09198`) |
| E2E WebKit celular | Painel abria abaixo da dobra (foco com `preventScroll`) | Painel trazido à vista antes do foco |
| Contrato v0.13.0 | Leitor offline deixara de conter `<SafeMarkdown` | Segmentação inline no offline; contrato histórico **não** alterado (`90e8baf`) |

## Revisão independente (I11 — subagente em contexto separado, somente leitura)

Veredito: **GO_CONDITIONAL**, sem P0/P1. Contrato, 74 testes de scripts, 627 testes do frontend e testes de backend direcionados reexecutados pelo revisor.

| ID | Sev. | Achado | Tratamento (`9fd3817`) |
| --- | --- | --- | --- |
| F1 | P2 | Cerca de código aninhada em lista (indentação ≥ 4) deixava de ser reconhecida pelo adapter → comentário `# …` virava título e quebrava a etapa (regressão desta release) | **Corrigido** + teste `fencesNestedInListItemsAreNeverSplitByCommentLines` |
| F2 | P3 | Tempo limite do Mermaid contava a espera na fila e o download do chunk | **Corrigido**: começa na vez do job, após o carregamento |
| F3 | P3 | Fixação da seção não era liberada ao arrastar a barra de rolagem | **Corrigido**: liberada em `pointerdown` |
| F4 | P3 | Cópia estruturada registrava o hash do material mesmo com o corpo editado na revisão | **Corrigido**: hash do próprio corpo; a referência guarda origem e revisão |

Respostas às 20 questões (resumo do revisor, verificadas): mapa visível (desktop; no celular oculto, não desmontado, por especificação) · estado preservado · leitor reutilizado · âncoras históricas válidas · nós redundantes sem perda · criação pela Biblioteca e pelo assistente · granularidade preservada · mídia/diagramas mantidos · origem e revisão preservadas · original intacto · rascunho · progresso isolado · importação segura · offline funcional (sem mudança de pacote) · sem regressão WebKit encontrada · backup banco + mídia · contratos históricos válidos · nenhum teste enfraquecido · nada antecipado (sem V77, `frame-src 'none'` exigido).

### Testes alterados (justificativa)

| Teste | Mudança | Por quê |
| --- | --- | --- |
| `library-semantic.spec.ts` | Mapa permanece (antes: ia para Leitura); asserção ciente do layout | Mudança intencional de contrato (I2) |
| `library-workspace.test.ts` | "Não representa Mastery" → **ausência** de Mastery | Requisito I3 (texto removido) |
| `markdown-hardening.test.ts` | "senão nada" → **nenhum `<img>`** + nota de imagem externa; offline com segmentação | Garantia equivalente/mais estrita |
| `journey-core.test.ts` | `SafeMarkdown` → `<SegmentedMarkdown` (que envolve SafeMarkdown, verificado no hardening) | Equivalente |
| `release-metadata`, `test_release_lineage`, `pwa-lifecycle` | Versão 0.13.1, nova cabeça, cache do SW | Padrão de toda release (ADR-0079) |

## Revisão pontual da ADR-0084 (pré-aceite)

| ID | Sev. | Achado | Tratamento |
| --- | --- | --- | --- |
| R-1 | P2 | `source_content_sha256` das cópias estruturadas gravava o hash da **cópia** (introduzido pela correção F4), divergindo da ADR e da semântica `source_*` = origem de todos os caminhos de importação; duplicava `content_sha256` | **Corrigido**: hash da revisão de origem; `LibraryJourneyCreationIT` verifica origem × cópia; contrato v0.13.1 exige |
| R-2 | P1 | **Atomicidade:** a revisão era verificada com leitura simples. Com PostgreSQL real, uma prévia antiga era aceita depois de uma edição já confirmada e a materialização ignorava um arquivamento concorrente | **Corrigido**: leitura da origem com `SELECT … FOR SHARE` (`findByIdForShare`). `LibraryJourneyConcurrencyIT` (12 casos: edição e arquivamento nos dois sentidos, 8 corridas não coordenadas, duplicidade) passa com o lock e **falha sem ele** (controle negativo: 3 falhas + 1 erro) |
| R-3 | P3 | Requisições duplicadas criam dois rascunhos (confirmado; sem deadlock, material intacto) | Guarda síncrona de envio na interface (Biblioteca e assistente); limitação documentada (ADR-0084 §7) |
| R-4 | — | Semântica de revisão (só campos materializados; metadados e proteção contra cópia não contam) e herança da proteção nas cópias | Documentada (ADR-0084 §5, spec §5) |
| R-5 | P3 | `DELETE /api/learning-resources/{id}` pode excluir um material usado só por cópias estruturadas (referência órfã; cópias intactas) | Documentado nos limites da proveniência textual |

Evidência após a revisão pontual (código final): backend unit **295/295** · IT **298/298** (ambiente limpo; +12 `LibraryJourneyConcurrencyIT`) · frontend **627/627**, typecheck, lint 0/91, format ✅ · scripts **74/74** · contrato v0.13.1 ✅ (agora exige lock compartilhado e hash de origem). CI oficial: ver §Pendências.

**Falha de CI registrada (não suprimida):** run `45843781067` no `2db62d4` — `LibraryJourneyConcurrencyIT` com 8 erros por *timeout* de barreira. Causa no **teste**: `CompletableFuture.supplyAsync` sem executor usa o `ForkJoinPool` comum, com paralelismo 1 no runner de 2 vCPUs, serializando as tarefas "concorrentes" (e tornando os testes de bloqueio vazios). Corrigido com executor dedicado; reproduzido localmente com `taskset -c 0,1` (16/16).

## Fechamento (A4)

| Etapa | Resultado | Evidência |
| --- | --- | --- |
| CI da candidata `af4f555` | ✅ 4/4 | run `45845125454` |
| Ensaio de rollback binário 0.12.7 ↔ 0.13.1 sobre V76 (isolado) | ✅ | JAR 0.12.7 do SHA `fe5728c`; V75 → V76 → 0.12.7 pronto sobre V76 (turma e `content_assets` preservadas) → 0.13.1 reaplicada; `ROLLBACK_DRILL_PASS=1` |
| Ensaio de recuperação banco + mídia (isolado) | ✅ | `RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=76 MEDIA_SYNTHETIC_RESTORED=1` |
| Acesso à VPS | ❌ **bloqueado** | chave `vps_kvm2_ed25519` protegida por senha (sem agente desbloqueado); `ramuvi.io` resolve para `187.41.124.247`, cuja chave de host ED25519 (`SHA256:0yPTZoxEHI91gAJ+KKyhd11b2w9+usz7PbnEG87vf5M`) não está em `known_hosts`; hosts conhecidos (`31.97.175.41`, `100.82.186.83`) sem resposta na porta 22. Não contornado |
| Backup pré-deploy, restauração do backup real, volume `media_data`, deploy, V76 em produção, backup pós-deploy | **não executados** (dependem do acesso) | produção segue `0.12.7` / `fe5728c` (readiness pública) |
| Produção (verificação pública, 16:02 UTC) | ✅ 0.13.1 / `2f4fe6e` no backend e no frontend | `/api/health/ready` UP; `/`, `/teach`, `/learn`, `/learn/offline`, `/projector`, `/offline.html`, `/sw.js` (`v0.13.1-offline-1`) 200; `/learn/login` 307; APIs protegidas (Biblioteca, Jornadas, turmas, mídia, ingestão) 401 sem sessão; HTTP e `www` → 308 `https://ramuvi.io/`; CSP com `frame-src 'none'`, `nosniff`, `X-Frame-Options: DENY`; certificado até 07/02/2027 |
| Autoria do deploy | **fora desta sessão** | esta sessão não teve acesso SSH; procedimento, backup e volume não presenciados |
| Merge da PR #182 | ✅ merge commit | `2f4fe6e`; `git diff 469f2cc origin/main` vazio |
| CI pós-merge | ✅ 4/4 | run `45850539407` |
| Tag / GitHub Release | ✅ `v0.13.1-rc.1` (prerelease, "não implantada") | https://github.com/Verit-lab/ramuvi/releases/tag/v0.13.1-rc.1 |
| Branches removidas | ✅ | locais: `feat/v0125-projector-immersive`, `feat/v0126-arena-navigation`, `feat/v0126-poll-responses`, `feat/v0126-quiz-consolidation`, `fix/live-material-follow`, `fix/settings-scrollspy`, `fix/settings-workspace-layout`, `fix/v0126-quiz-switch-mobile`, `fix/v0126-review-findings`, `integration/v0127-architecture-quality`, `refactor/v0126-interaction-flow`, `integration/v0130-rich-content-media` (squash #181, árvore idêntica a `a9a44a0`), `integration/v0131-content-explorer-reuse`; remotas: `integration/v0130-rich-content-media`, `integration/v0131-content-explorer-reuse` (apagada no merge) |
| Branches preservadas | ✅ | `main`; `fix/recovery-encrypted-backup-gates` (PR #151 aberta); `feat/v0.12.6-rich-content-media` (documento exclusivo não integrado); `fix/v0124-live-join-identity` (worktree com alterações não commitadas); `integration/v0126-arena-consolidation` (integrada, presa à worktree `arena-dev-v0126` — remoção manual opcional); 6 branches dependabot (PRs abertas); worktrees `arena-dev-vps-staging`, `ramuvi-recovery`, `ramuvi-v0126-rich-content` |

## Riscos residuais

- Sem acesso à VPS: volume `media_data`, backup com mídia e schema real de produção (V75 inferido pela versão pública) **não verificados**.
- Etapas estruturadas não se atualizam no lugar (decisão ADR-0084); o professor recria a estrutura.
- Mermaid ainda pode bloquear a thread principal durante o layout síncrono de um diagrama extremo (tempo limite libera a fila; worker não justificado).
- Itens adiados da auditoria: AAD offline (A-16), placeholder com dimensões reais (A-18), reverificação de hash ao servir (A-21), assets de prévias do Notion só inventariados (A-17).
- `pwa-upgrade-recovery` no WebKit e o flaky WebSocket de "I1 — central da turma" seguem como na v0.13.0 (não reproduzidos/sem relação); **compatibilidade Safari/iOS não declarada** sem homologação física.
- Cenário integrado de 17 passos: verificado por partes (E2E `content-explorer-reuse` e `content-cross-surface`, `LibraryJourneyCreationIT`, `JourneyLibraryExportIT`, ensaio de recuperação). **Não** executado como um único cenário: Quiz na Arena, download offline real com OIDC e reuso em segunda turma pela UI dependem de homologação humana.

## Pendências

| Tipo | Item |
| --- | --- |
| Bloqueador técnico | nenhum — CI oficial **4/4 ✅** no `353cd3b` (run `45759439418`); commits posteriores só de documentação |
| Aceite humano | ADR-0084 (e 0079–0083); retenção/LGPD (`OPERATIONS.md` §6); homologação física (iPhone/Android, tablet, projetores 4:3 e 16:9, zoom 200%, leitor de tela, temas) |
| Merge | não autorizado (A4) — PR #182 em rascunho |
| Deploy | não autorizado (A4) — exige volume de mídia, backup banco + mídia e roteiro `OPERATIONS.md` §4 |
| Publicação formal | tag `v0.13.1-rc.1` não criada; aceite v0.13.1 permanece NO-GO |

## Parecer

**GO_CONDITIONAL.** Funcionalidades implementadas e verificadas por testes automatizados (unit, IT com PostgreSQL real, E2E Chromium/WebKit, contratos, ensaio de recuperação) e revisão independente sem P0/P1; CI oficial 4/4 ✅ no `353cd3b` (run `45759439418`); condicionado ao aceite humano, à homologação física e à autorização A4.
