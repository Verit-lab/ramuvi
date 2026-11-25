# v0.13.0 — Estado da candidata e checkpoint

**Parecer atual:** NO_GO (release em construção). Merge, tag, deploy e volumes de produção: **não autorizados** (A4).

## Checkpoint

```text
Release:        v0.13.0 Rich Content & Media
Incremento:     I0 concluído; I1 em andamento
Branch:         integration/v0130-rich-content-media (base origin/main fe5728c)
Último commit:  ver git log
Implementações: I0 (docs + ADR-0080/0081)
Testes:         nenhum novo executado ainda
Bloqueios:      nenhum técnico
Riscos:         ver MEDIA_SECURITY.md §2
Decisões pendentes (humanas): retenção/LGPD de mídia; volume de produção; aceite ADR-0079/0080/0081
Próxima ação:   I1 — parser arena-outline-v2 + fixtures de paridade + content-anchors no leitor
```

## Baseline

| Item | Valor |
| --- | --- |
| main | `fe5728c` (PR #180) |
| CI main | run `45531289293` — 3/4 jobs ✅ no momento da auditoria, E2E Chromium em execução |
| Schema | V75 |

## Evidências por incremento

_(preenchido a cada incremento)_
