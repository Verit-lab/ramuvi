# v0.13.1 — Plano de implementação e rastreabilidade

Branch única `integration/v0131-content-explorer-reuse` (base `a9a44a0`): as fatias são commits independentes e reversíveis; branches separadas não trariam benefício concreto (um único autor, revisão por PR).

| Incremento | Entrega | Commit(s) | Rollback |
| --- | --- | --- | --- |
| I0 | Auditoria, specs, ADR-0084 | docs desta pasta | — |
| I1 | Pendências v0.13.0: SSRF IPv6, allowlist S3, memória raster, timeout Mermaid, imagens externas, destaques no Learn/offline | `e5c163d`, `a576670`, `90e8baf` | reverter commits (sem dados) |
| I2/I3 | Mind Map Explorer (painel lateral, estado, mobile, teclado, nós redundantes) | `c696e31` | reverter commit (só frontend) |
| I4–I6 | Biblioteca → Nova Jornada (backend `LIBRARY`, materialização canônica, uso estruturado; frontend nos dois pontos de entrada; exportação sem H2/H3 duplicado) | `847b8ff`, `02f350d` | reverter; Jornadas já criadas continuam válidas (são Jornadas comuns) |
| I7 | Notion com imagens → Jornada via Biblioteca | `ea532d4` | reverter (só frontend) |
| I8 | Offline: sem mudança de pacote; leitor offline segmenta destaques; SW `v0.13.1-offline-1` | `90e8baf`, governança | voltar o SW invalida cache (comportamento padrão) |
| I9 | `media-capacity.sh` + systemd de exemplo; ensaio de recuperação com mídia | commit de governança | scripts só leitura / projeto efêmero |
| I10 | Versão 0.13.1, herdeira na linhagem, contrato, gate, CI, template NO-GO, docs | commit de governança | — |

## Ordem de verificação

1. Unit + IT do backend (ambiente limpo, sem variáveis do stack E2E).
2. Frontend: typecheck, unit, lint (0 erros / 91 avisos = baseline), format, build, audit.
3. Scripts de release + contratos (v0.13.1 e cadeia histórica).
4. E2E Chromium/WebKit em Compose isolado (seleção da CI + specs de conteúdo).
5. Ensaio de recuperação integrado.
6. Revisão independente (contexto separado).
7. CI oficial no SHA final.

## Condições de parada

Qualquer contrato histórico quebrado, teste enfraquecido sem justificativa equivalente, ou necessidade de migration destrutiva ⇒ parar e registrar.
