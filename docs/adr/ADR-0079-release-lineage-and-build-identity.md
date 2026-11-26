# ADR-0079 — Linhagem de contratos de release e identidade do build implantado

- **Status:** Aceito pelo responsável do projeto em 2026-11-26 (fechamento da v0.13.1, autorização A4). Implementado na v0.12.7; estendido na v0.13.1 (herdeira 0.13.1 na mesma cabeça V76, contrato selecionado pela versão).
- **Data:** 2026-11-24
- **Decisores:** equipe Ramuvi
- **Escopo:** governança de release · operação

## Contexto

- Os metadados (`pom.xml`, `package.json`, `package-lock.json`) ficaram em `0.12.3` durante v0.12.4–v0.12.6, embora V74/V75 e várias PRs tenham sido integradas. Só existem tags `rc` até `v0.12.4-rc.2`.
- Cada verificador histórico (`verify-v0.10` … `verify-v0.12.2`) fixa as versões de artefato que conhece (regex ou igualdade). Elevar a versão quebraria a cadeia; nas releases anteriores a "solução" foi ampliar cada regex (`0\.12\.[0123]`).
- A CI executava apenas `verify-v0.10-contract.sh`: os contratos v0.11–v0.12.3 nunca rodavam na CI.
- `release-gate.sh` não conhecia V74/V75: com V75 presente caía no ramo V73 e validava o schema como 73.
- Produção expõe `buildSha` no backend, mas não a versão; o frontend não expõe nada (v0.12.6 R-2).

## Decisão

1. **Versão do produto = versão dos artefatos.** A v0.12.7 eleva pom/package/lock para `0.12.7`. A candidata é identificada pela tag `v0.12.7-rc.N` no SHA do merge; "estável" só existe após `release-gate.sh final` com aceite `GO` (nunca automaticamente).
2. **Linhagem explícita (`scripts/release/release-lineage.sh`).** Cada sucessora registra `versão|cabeça do schema|contrato próprio`. O contrato da sucessora:
   - exige artefatos **exatamente** na sua versão (`check-metadata.sh`);
   - executa a cadeia histórica completa com `RAMUVI_CONTRACT_HEIR=<versão>`;
   - exige a cabeça de schema registrada, migrations aditivas e nenhuma migration além dela.
   Um verificador histórico aceita uma versão diferente da sua **somente** quando `RAMUVI_CONTRACT_HEIR` é igual à versão do artefato, essa versão está registrada e o contrato dela existe. A variável é definida pelo contrato da herdeira; quem a define manualmente ao rodar um verificador antigo isolado contorna só o pin de versão daquele verificador — por isso a CI e o gate executam sempre o contrato da herdeira, que exige versão exata e schema. Os pins originais não foram ampliados nem removidos.
3. **CI executa o contrato-cabeça** (`verify-v0.12.7-contract.sh` quando V75 existe), que cobre toda a cadeia.
4. **Gate de release** mapeia V75 → contrato v0.12.7, schema 75, versão estável `0.12.7`, backup de origem V73–V75 e aceite `--expected-version 0.12.7`.
5. **Aceite operacional fail-closed:** `docs/v0.12.7/RELEASE_ACCEPTANCE_TEMPLATE.json` herda todos os gates da v0.12.3 e acrescenta cinco (restore V74/V75, identidade do build implantado, piloto do Formativo no projetor, isolamento de canal docente/contas, revisão independente + CI).
6. **Identidade do build:** backend gera `build-info` (versão do POM) e informa `version` e `buildSha` em `/api/health/{live,ready}`; o frontend publica `<meta name="ramuvi-build" content="<versão>+<sha12>">`, aceitando apenas semver e SHA hexadecimal. As imagens mantêm `org.opencontainers.image.revision`.
7. **Nenhuma migration** é criada para acompanhar a versão; a cabeça permanece V75.

## Consequências

### Positivas

- Uma nova release adiciona uma linha na linhagem e um contrato próprio, sem tocar nos **pins** dos verificadores antigos. Ainda é preciso: ajustar o contrato da herdeira anterior se a nova schema head a ultrapassar, um ramo no `release-gate.sh` e a lista de gates em `v011-readiness.py`.
- A CI passa a exercitar todos os contratos históricos.
- O SHA e a versão implantados são verificáveis publicamente sem segredos.

### Custos e riscos

- Os verificadores v0.10, v0.11, v0.12 e v0.12.2 passaram a carregar a linhagem (uma condição adicional por pin).
- `RAMUVI_CONTRACT_HEIR` definido manualmente faz um verificador antigo aceitar a versão herdeira; isso é aceitável porque o contrato da herdeira (o que a CI e o gate executam) também exige versão exata e schema.
- v0.12.4–v0.12.6 continuam sem metadados próprios; o histórico não é reescrito (tags e releases intocadas).

## Alternativas consideradas

- **Ampliar as regex para `0\.12\.[0-7]`:** repete o padrão que causou a deriva e é proibido pelo escopo.
- **Remover pins dos verificadores antigos:** enfraquece gates históricos.
- **Contratos retroativos v0.12.4/5/6:** criariam evidência para versões que nunca foram publicadas com metadados próprios.

## Critérios de validação

- [x] `verify-v0.12.7-contract.sh` passa na árvore da candidata e executa a cadeia inteira.
- [x] Sem herdeira registrada, `verify-v0.10-contract.sh` continua falhando para `0.12.7` (`test_release_lineage.py`).
- [x] Template v0.12.7 inicia `NO-GO`; atestado da v0.12.3 não aprova a v0.12.7 (`test_v0127_readiness.py`).
- [ ] CI oficial 4/4 no SHA da PR.
- [ ] `/api/health/ready` e `<meta name="ramuvi-build">` de produção iguais ao SHA implantado (gate operacional).

## Relações

- ADRs relacionados: ADR-0025 (release readiness e versionamento), ADR-0077 (V74).
- Substitui: nenhum
- Substituído por: nenhum
