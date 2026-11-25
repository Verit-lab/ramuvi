# v0.12.7 — Baseline arquitetural

Baseline `e770ec6` (24/11/2026). Medições por leitura de código, `wc -l`, `eslint`, execução local; nada inferido como número.

## Fronteiras relevantes (mantidas)

| Área | Estrutura vigente | Decisão v0.12.7 |
| --- | --- | --- |
| Realtime | `SessionSocketHandler` + `SessionRealtimeGateway` com três audiências (professor, participante, projetor); `RealtimeEventAudienceTest` registra a audiência revisada de cada evento | Mantida; canal docente passou a exigir `ROLE_TEACHER` |
| Projetor | `ProjectorController` → `SessionRuntimeSnapshotService.projector` (`PublicRuntimeSnapshot`) + `/ws/projector` | Campo aditivo `learningCheck` |
| Quiz × Learning Core | `quiz` (XP no lock, ADR-0037) × `interaction` (`InteractionRun`, Evidence, sem XP) | **Separados**; projeção formativa por view própria |
| Identidade do aluno | OIDC (`ROLE_STUDENT`) × convidado por código (`arena-dev-device:*`) | Conta nunca usa credenciais DEVICE (Jornadas alinhadas a `/learn/live`) |
| Leitores de conteúdo | `SafeMarkdown` comum; variações por ambiente (Biblioteca com âncoras, projetor sem links, offline próprio) | Política de URL compartilhada; âncoras/offline → v0.13 |
| Release | verificadores por versão encadeados; gate com escada de schemas | Linhagem explícita (ADR-0079), contrato-cabeça na CI |

## Medidas antes → depois

| Medida | Antes (`e770ec6`) | Depois (candidata) | Como |
| --- | --- | --- | --- |
| Lint frontend (avisos) | 102 | 91 | `eslint` |
| Testes unitários frontend | 537 | ver `RELEASE_CANDIDATE.md` | `npm test` |
| Requisições de capacidades por carga `/learn/live` | 2 | 1 | E2E `learner-stabilization` (contagem de rota) |
| Cópias da política de URL dos leitores | 5 (3 idênticas) | 3 (1 compartilhada + Arena https-only + offline sem links) | `grep` |
| Tipos de palco sem projeção | 1 (`LEARNING_CHECK`) | 0 | `LiveStageType` × `ProjectorView` |
| Contratos de release executados na CI | v0.6→v0.10 | v0.6→v0.12.7 | `ci.yml` |
| Versão observável em produção | backend SHA apenas | backend SHA + versão; frontend `<meta name="ramuvi-build">` | `HealthController`, `layout.tsx` |
| `ArenaView.tsx` / `ProjectorView.tsx` (linhas) | 1.732 / 1.148 | 1.728 / 1.199 | `wc -l` |
| Schema | V75 | V75 | migrations |

Não medido nesta execução (sem ambiente comparável): latência p50/p95, consultas por fluxo, memória, tamanho de bundle antes/depois. Nenhum número foi estimado.
