# Governança normativa de releases por fases (ADR-0106)

**Estado:** normativo desde 2026-12-11. Ferramenta: `scripts/release/release-governance.py`.
Política: [`GATE_CATALOG.json`](GATE_CATALOG.json) + [`IMPACT_MAP.json`](IMPACT_MAP.json) +
avaliadores (o digest de todos eles vincula cada decisão).

A ferramenta **decide e registra**; nunca implanta, abre tráfego, cria tag ou publica.
Saída 0 = GO da fase pedida; 2 = NO_GO; qualquer erro de entrada é NO_GO (fail-closed).

## Classes

| Classe | Regra |
|---|---|
| A — recorrente (21) | Evidência no SHA exato da candidata, dentro de 7 dias. Sem reuso, sem N/A. |
| I — impacto (41) | Evidência no SHA, ou reuso de PASS de um SHA ancestral (até 30 dias) quando o mapa de impacto não aponta mudança em nenhum domínio do critério nem em domínio transversal. Revisor do reuso obrigatório. N/A só com justificativa objetiva, flag pretendida `false` ou matriz de suporte, prova íntegra de não exposição e revisor. |
| H — rota histórica (4) | Decisão de rota obrigatória. `SUPPORTED`: ensaio no SHA. `UNSUPPORTED`: NOT_APPLICABLE com rota suportada declarada, fundamentação, responsável, revisor distinto, data e arquivo íntegro. Nunca PASS. |

Um tipo de evidência não substitui outro (`CI`, `SYNTHETIC`, `PHYSICAL`, `PROVIDER`, `RECOVERY`,
`REVIEW`, `DECISION`, `SCAN`, `ARTIFACT`, `OPERATIONS`, `RUNTIME`). FAIL/BLOCKED declarados nunca
são ocultados por N/A, reuso ou decisão de rota. Testes ignorados exigem justificativa.

## Impacto

`release-governance.py impact --base <sha> --head <sha>` lista cada arquivo alterado (renomeação =
remoção + adição) e os domínios dele. Todas as regras que casam são unidas. Caminho sem regra, ou
casado só por regra `catchAll` (por exemplo, um pacote Java ou recurso novo em `backend/src/main`), é
`UNKNOWN`. `UNKNOWN`, `dependencies`, `infra`, `security`, `flags` e `build` são transversais.
`docs`, `release-scripts`, `ci`, `design`, `tests` e `tooling` não alteram o runtime, mas testes
alterados também carregam o domínio funcional e invalidam o reuso correspondente.

## Fases

| Fase | Comando | GO exige | Autoriza |
|---|---|---|---|
| PREPARE | `prepare` | política válida; registro de evidências da candidata; CI exata (jobs obrigatórios); candidata contida na main; artefatos com revisão/buildSha da candidata e imagens de rollback; backup V86 com restauração verificada, cópia externa, ≤ 24 h; autorização `DEPLOY` nomeada para SHA/ambiente; plano de rollback; todos os critérios com fase PREPARE resolvidos | somente a janela |
| DEPLOY | `deploy-check` | GO_PREPARE íntegro (≤ 48 h) com mesmo SHA, política, ambiente e flags; manutenção ativa; tráfego fechado; 0 sessões ativas; nenhuma operação concorrente; trava de implantação obtida; escritas suspensas; backup fresco (≤ 2 h) posterior à suspensão; mesmo plano de rollback; critérios com fase DEPLOY resolvidos | implantação restrita, sem tráfego |
| VERIFY | `verify` | cadeia PREPARE→DEPLOY íntegra; registro de evidências válido e evidências de PREPARE/DEPLOY inalteradas; início real dos contêineres (`startedAt`) posterior ao GO_DEPLOY; observação do runtime **do ambiente alvo, posterior a esse início**; buildSha/versão do backend, identidade do frontend e digests iguais aos aprovados; histórico Flyway igual ao da árvore da candidata; health UP; flags efetivas = pretendidas; HTTPS/TLS em todos os domínios esperados; OIDC por HTTPS; contagens acadêmicas antes = depois; 0 erros 5xx com observabilidade verificada; tráfego ainda fechado; evidências RUNTIME por critério | liberação controlada de tráfego. Em NO_GO: manter manutenção e aplicar o rollback autorizado (nunca binário anterior sobre schema novo) |
| PUBLISH | `publish` | cadeia PREPARE→DEPLOY→VERIFY íntegra e da mesma execução; todos os 66 critérios resolvidos em todas as fases; autorização `PUBLISH` posterior ao VERIFY; alvo da tag = SHA em execução = candidata; compatibilidade com o gate legado | tag anotada e release no `tagTarget` |

`report` produz a reconciliação dos 66 critérios em todas as fases, sem decidir.

## Registro de evidências (privado, fora do Git)

```json
{"candidateSha": "<40 hex>", "records": [{
  "gateId": "<id>", "phase": "PREPARE|DEPLOY|VERIFY|PUBLISH", "kind": "<tipo>",
  "result": "PASS|FAIL|PARTIAL|PENDING|BLOCKED|NOT_APPLICABLE", "sha": "<SHA testado>",
  "evidenceRef": "<caminho relativo à --evidence-root>", "evidenceSha256": "<64 hex>",
  "verifiedBy": "<nome>", "verifiedAt": "<ISO-8601>", "skipped": 0, "skipsJustified": "",
  "flags": {"APP_...": false}, "environment": "ci|isolated|physical|production|...",
  "device": "", "os": "", "browser": "", "provider": "", "reuseReviewedBy": "",
  "notApplicable": {"justification": "", "flag": "", "scopeRef": "", "reviewedBy": "",
                    "nonExposureEvidence": {"evidenceRef": "", "evidenceSha256": ""}},
  "routeDecision": {"route": "SUPPORTED|UNSUPPORTED", "supportedRoute": "", "justification": "",
                    "decidedBy": "", "reviewedBy": "", "decidedAt": ""}}]}
```

Uma combinação `gateId/phase/kind` aparece no máximo uma vez. Não reescrever SHA ou data de
evidência antiga: o reuso é calculado pela ferramenta a partir do SHA original.

## Execução de referência

```bash
G=scripts/release/release-governance.py
COMMON=(--candidate "$SHA" --intended-flags flags.json --evidence-root "$EVID" --registry registry.json \
        --expected-host ramuvi.com --expected-host ramuvi.io)
python3 $G prepare "${COMMON[@]}" --baseline "$PROD_SHA" --ci-run-id "$RUN" --artifacts artifacts.json \
  --backup backup.json --authorization auth-deploy.json --rollback-plan rollback.md --output prepare.json
python3 $G deploy-check "${COMMON[@]}" --prepare-record prepare.json --window window.json --output deploy.json
#   ... implantação restrita pelo procedimento oficial, sem abrir tráfego ...
python3 $G verify "${COMMON[@]}" --prepare-record prepare.json --deploy-record deploy.json \
  --runtime runtime.json --output verify.json
python3 $G publish "${COMMON[@]}" --prepare-record prepare.json --deploy-record deploy.json \
  --verify-record verify.json --authorization auth-publish.json --tag-target "$SHA" \
  [--legacy-supersession supersession.json] --output publish.json
```

Registros não são sobrescritos. Repetir com as mesmas entradas **e o mesmo `--now`** gera bytes
idênticos (idempotente); sem `--now` fixo, a nova execução precisa de outro arquivo. Em execuções
concorrentes apenas um registro é criado. Todas as fases revalidam o registro de evidências e as
flags pretendidas; as evidências de uma fase já decidida não podem mudar depois (digest por fase).

## Relação com o gate legado

`release-gate.sh final` e `v011-readiness.py` continuam válidos e inalterados. No fluxo por fases,
a verificação técnica pré-janela usa `release-gate.sh local` mais `prepare`; o `final` legado, que
exige os 66 PASS (inclusive identidade de runtime), só é satisfazível depois do VERIFY. GO_PUBLISH
não aceita N/A sem a decisão revisada de substituição descrita no ADR-0106.

## Limites

- `recordSha256` detecta edição de registros, não autentica o autor (não há assinatura).
- SHA-256 de evidência prova integridade do arquivo, não veracidade nem identidade do revisor.
- O mapa de impacto é conservador por caminho; não substitui revisão humana de dependências
  semânticas (por exemplo, contrato implícito entre módulos sem arquivo em comum).
- Toda evidência precisa registrar as flags em vigor e elas devem ser iguais às pretendidas.
  A E2E principal da CI roda com OIDC e ingresso ao vivo desligados (produção os mantém ligados),
  então sua evidência fica PARTIAL até existir execução no perfil pretendido.

Reconciliação atual da v0.14.0: [V014_RECONCILIATION_20261211.md](V014_RECONCILIATION_20261211.md).
