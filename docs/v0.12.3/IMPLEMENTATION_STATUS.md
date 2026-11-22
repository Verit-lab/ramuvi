# Ramuvi v0.12.3 — relatório de implementação e evidências

**Escopo:** estabilização de acesso ao vivo e isolamento de contas em navegadores compartilhados; auditoria E0–E2 e preparação E3/E4 por fatias. Base `main` 87faaa5 (landing da PR #160 integrada antes da branch).

## Entregas do incremento

- I0: inventário reproduzível (`scripts/engineering/inventory-v0123.py`), código e versões alinhadas a `0.12.3`.
- I1: Home autenticada usa somente sessões de matrícula OIDC; `/learn/live` verifica sessão antes de mostrar aulas, com modo conta e convidado distintos. Sessões 401/403/404 previamente observadas não acionam fallback silencioso. `MemberLiveClasses` informa estado vazio e flag OFF quando usado como página.
- I2: relatório de diagnóstico Untangle/SOLID/DRY/KISS/YAGNI e riscos documentados em `RELEASE_PLAN_AND_AUDIT.md`. Arquivos longos são **hipóteses**, não defeitos presumidos. Respeitar o limite de auditoria: não há revisão humana linha a linha de todos os 509 arquivos Java.
- I3: removida duplicidade de leitura de token legado na Home verificada; alterações localizadas, sem API/migration.
- I4: backlog arquitetural v0.12.4 em `../v0.12.4/REFACTOR_BACKLOG.md`.
- I5: testes de caracterização E2E com conta A, token B, feature flag ON/OFF, sessão revogada/indisponível, convidado explicitamente por código; contrato próprio de release com **todos** os gates anteriores e mais três gates, NO-GO por padrão.

## Evidência local (atualizar com CI da PR)

- `frontend`: lint, TypeScript, 473/473 unitários, build de produção: aprovados na worktree.
- E2E alvo Chromium e WebKit móvel: 26/26 cenários de estabilização/retorno aprovados no build de produção v0.12.3, incluindo sessão OIDC 404, Chromium e WebKit móvel. CI oficial ainda precisa reconfirmar no SHA da PR.
- `scripts/release`: 27 testes de readiness aprovados; `check-metadata.sh --require-license` e `verify-v0.12.3-contract.sh` aprovados.
- Alterações Java apenas no `pom.xml` para versão; sem nova migration; V73 permanece aditiva e os flags v0.12.2 seguem OFF.

## Pendências de aceite operacional e limites

- CI 4/4 na PR e pós-merge ainda a anexar ao SHA final.
- OIDC real Google/Microsoft em HTTPS, Safari/iOS/Android físicos, observabilidade sob carga e ensaio de backup/restauração da VPS permanecem sem evidência neste relatório.
- Acesso SSH à VPS/identificação de imagem, `buildSha` e aceite LGPD seguem na issue #159: **NO-GO para deploy e tag estável**. Nunca usar `docker compose down --volumes` em produção.
- Rollback desta fatia de código: revert do commit/merge e republicação da imagem anterior; não há migration nova na v0.12.3, mas o fallback de identidade precisa de testes específicos após rollback.
