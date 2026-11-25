# v0.13.0 — Estado da candidata e checkpoint

**Parecer atual:** NO_GO (release em construção). Merge, tag, deploy e volumes de produção: **não autorizados** (A4).

## Checkpoint

```text
Release:        v0.13.0 Rich Content & Media
Incremento:     I0 e I1 concluídos; próximo I2
Branch:         integration/v0130-rich-content-media (base origin/main fe5728c)
Último commit:  ver git log
Implementações: I0 (docs + ADR-0080/0081); I1 (outline v2, âncoras canônicas nos leitores)
Testes:         ver "Evidências por incremento"
Bloqueios:      nenhum técnico
Riscos:         ver MEDIA_SECURITY.md §2
Decisões pendentes (humanas): retenção/LGPD de mídia; volume de produção; aceite ADR-0079/0080/0081
Próxima ação:   I2 — V76 content_assets + MediaStore + registro da herdeira 0.13.0 (contrato v0.12.7 falha com V76)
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
