# v0.13.0 — Estado da candidata e checkpoint

**Parecer atual:** NO_GO (release em construção). Merge, tag, deploy e volumes de produção: **não autorizados** (A4).

## Checkpoint

```text
Release:        v0.13.0 Rich Content & Media
Incremento:     I0 e I1 concluídos; I2 implementado localmente (commit WIP, não publicado)
Branch:         integration/v0130-rich-content-media (base origin/main fe5728c)
Último commit:  ver git log
Implementações: I0 (docs + ADR-0080/0081); I1 (outline v2, âncoras canônicas nos leitores)
Testes:         ver "Evidências por incremento"
Bloqueios:      nenhum técnico
Riscos:         ver MEDIA_SECURITY.md §2
Decisões pendentes (humanas): retenção/LGPD de mídia; volume de produção; aceite ADR-0079/0080/0081
Próxima ação:   concluir governança da V76 antes de push: (1) release-gate.sh — ramo V76→0.13.0, pin -ge 76, faixa de schema do backup; (2) scripts/release/tests: test_release_lineage.py (cabeça 0.13.0, versão não registrada 0.13.1) + test_v0130_readiness.py; (3) mvn verify completo + E2E; (4) teste HTTP dos endpoints de mídia de Jornada/compartilhamento/Minha Biblioteca; depois I3 (upload raster + leitor de imagens).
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
