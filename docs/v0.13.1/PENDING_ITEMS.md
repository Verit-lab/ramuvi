# v0.13.1 — Classificação final das pendências (v0.13.0, v0.13.1 e ADRs)

**Data:** 2026-11-26. Classes: **Resolvida** · **Validada** (comportamento confirmado por teste, sem mudança) · **Risco aceito** · **Homologação humana** · **Transferida** (release futura) · **Bloqueador**.

## Da v0.13.0 (`docs/v0.13.0/RELEASE_CANDIDATE.md`, `MEDIA_SECURITY.md`, `OPERATIONS.md`)

| Item | Classe | Evidência / destino |
| --- | --- | --- |
| P1-1 backup offsite sem mídia | Resolvida (v0.13.0) | `test_offsite_also_ships_encrypted_media…` |
| P2-1 mídia offline interrompida | Resolvida (v0.13.0) | `deleteMediaOf` |
| P2-2 rollback deixa pacotes offline v2 inacessíveis | Risco aceito | `OPERATIONS.md` §5 (sem perda; orientação antes de rollback) |
| P2-3 Windows-1252/UTF-16 | Resolvida (v0.13.0) | testes de extração |
| P3-1/P3-2 UUID leniente, legenda do Notion | Resolvida (v0.13.0) | — |
| P3-3 Mermaid sem tempo limite / worker | Resolvida (tempo limite) · Risco aceito (layout síncrono extremo) | v0.13.1 `mermaid-render.ts`; worker não justificado |
| P3-4 placeholder sem dimensões reais | Risco aceito · Transferida (v0.14 Redesign) | — |
| P3-5 IPv6 64:ff9b:1::/48, Teredo; host S3 genérico | Resolvida (v0.13.1) | `SafeMediaFetcherTest` |
| P3-6 memória de PNG 16 bits | Resolvida (v0.13.1) | `RasterImageProcessorTest` |
| P3-7 hash não reverificado ao servir | Risco aceito | integridade em repouso por `media-inventory`/`verify-media-backup` |
| P3-8 mídia offline sem AAD | Risco aceito · Transferida (próxima mudança de pacote) | `AUDIT.md` §3 |
| P3-8 órfãos de prévia do Notion | Validada (inventariados) · Risco aceito | `media-inventory.sh`; exclusão só manual (retenção aprovada) |
| P3-9 destaques `<aside>` nos leitores de corpo inteiro | Resolvida (v0.13.1) — era perda de texto no Learn/offline | `SegmentedMarkdown` |
| Monitoramento do disco de mídia | Resolvida (ferramenta) · Homologação humana (agendamento/alerta na VPS) | `media-capacity.sh` + systemd de exemplo |
| `rehearse-recovery.sh` sem mídia | Resolvida | ensaio integrado `MEDIA_SYNTHETIC_RESTORED=1` |
| Flaky WebKit "I1 — central da turma" (WebSocket) | Risco aceito (não reproduzido; sem relação) | E2E v0.12.2 isolado 16/16 nas execuções da v0.13.1 |
| `pwa-upgrade-recovery` no WebKit | Risco aceito · Homologação humana | limitação do runner; Safari/iOS não declarado |
| Offline v2 só em Chromium no E2E | Homologação humana | iPhone/Android físicos |
| Quiz e retomada no mesmo cenário rico; offline real com OIDC | Homologação humana | — |
| Retenção/LGPD de mídia | Resolvida (decisão) | proposta aprovada sem exclusão automática (`OPERATIONS.md` §6) |
| Volume de produção `media_data` | Bloqueador de deploy até acesso à VPS | ver `RELEASE_CANDIDATE.md` §Deploy |
| Anomalia de histórico `ce792f8` | Resolvida (v0.13.0 integrada por squash) | — |

## Da v0.13.1

| Item | Classe | Evidência / destino |
| --- | --- | --- |
| Revisão independente F1–F4 | Resolvida | `9fd3817` |
| Revisão pontual ADR-0084 R-1 (hash), R-2 (atomicidade) | Resolvida | `2db62d4`, `LibraryJourneyConcurrencyIT` |
| Idempotência persistente da materialização (R-3) | Risco aceito | guarda de interface; exige schema |
| Proveniência para múltiplos professores; sem FK; consulta por prefixo (R-5) | Risco aceito · Transferida (v0.13.3 Identity & Access / multi-tenant) | ADR-0084 §limites |
| Atualização de etapas estruturadas entre revisões | Risco aceito | ADR-0084 |
| Proteção contra cópia e metadados das cópias herdados só na criação | Risco aceito (documentado) | ADR-0084 §5 |
| Explorador fora da Biblioteca (Learn/Arena/projetor) | Transferida (fora do escopo da v0.13.1) | `CONTENT_EXPLORER_SPEC.md` §7 |
| Nova revisão de Jornada publicada sem interromper alunos | Transferida (exige avaliação de progresso) | `AUDIT.md` §3 |
| Acessibilidade manual (leitor de tela, zoom 200%, contraste), tablets, projetores 4:3/16:9, temas | Homologação humana | não executada |
| Cenário integrado de 17 passos em sequência única | Homologação humana | verificado por partes (E2E, IT, ensaio) |
| Rollback binário 0.12.7 sobre V76 | Validada em stack isolado se executado — ver `RELEASE_CANDIDATE.md` | — |

## ADRs

| ADR | Situação |
| --- | --- |
| 0079, 0080, 0081, 0082, 0083, 0084 | **Aceitas** em 2026-11-26 |
| 0073, 0078 | Inalteradas (fora do escopo de aceite desta release) |

Nenhum item classificado como defeito crítico (P0/P1) permanece aberto.
