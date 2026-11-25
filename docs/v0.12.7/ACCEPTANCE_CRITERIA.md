# v0.12.7 — Critérios de aceite

| # | Critério | Verificação | Estado |
| --- | --- | --- | --- |
| A-01 | Baseline registrada | `AUDIT.md` §2, CI `45507550919` | ✅ |
| A-02 | Projetor mostra o Formativo só com dados autorizados: nada enquanto preparado; enunciado/alternativas/contagem ao abrir; gabarito e distribuição só após revelar; sem ids, nomes, Evidence ou confiança | `LearningCheckIT.projectorSeesOnlyAuthorizedAggregatesAtEachPhase`, `learning-check-projection.test.ts`, E2E `critical-flows` (fases, sem nome, reconexão) | ✅ local · E2E: ✅ (RC §3) |
| A-03 | Formativo sem XP | E2E existente (`/api/score-events` vazio) | ✅ preservado |
| A-04 | Aluno OIDC não entra no canal docente | `TeacherSocketAuthorizationTest` | ✅ |
| A-05 | Conta verificada não usa credenciais DEVICE de outro aluno | E2E `verified-journey-i3` (fail-closed + convidado) | ✅ (RC §3) |
| A-06 | `Tabs`: `tablist`/`tab`/`tabpanel`, `aria-controls`, `aria-labelledby`, ids únicos, setas/Home/End | `ui-primitives.test.ts` + E2E `arena-shell` 320–1920 px | ✅ unit · E2E: ✅ (RC §3) |
| A-07 | Textos de Enquete no backend; enums/APIs/eventos/histórico intactos | diff; `grep` sem `Votação` em mensagens | ✅ |
| A-08 | Capacidades: 1 requisição por carga, sem cache entre contas | unit + E2E | ✅ unit · E2E: ✅ (RC §3) |
| A-09 | Metadados `0.12.7` alinhados; contrato v0.12.7 executa a cadeia histórica; pins históricos continuam fail-closed | `check-metadata.sh`, `verify-v0.12.7-contract.sh`, `test_release_lineage.py` | ✅ |
| A-10 | Template de aceite v0.12.7 inicia NO-GO e herda todos os gates | `test_v0127_readiness.py`, CI | ✅ |
| A-11 | Versão e SHA implantados observáveis sem segredos | `SecurityAndMigrationIT`, `build-identity.test.ts` | ✅ |
| A-12 | Sem migration nova; V75 preservada | contrato v0.12.7 (nada além de V75) | ✅ |
| A-13 | Lint sem avisos novos e redução justificada | 102 → 91, sem supressões | ✅ |
| A-14 | CI oficial 4/4 no SHA da PR | GitHub Actions | em execução (PR #180) |
| A-15 | Aceite humano, merge, deploy, release estável | A4 | **pendente (não autorizado)** |
