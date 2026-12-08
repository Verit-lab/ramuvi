# I06.4 — Estabilização do leitor offline e regressão

06/12/2026. Revisão de aplicação e testes `f182d2b0afd376f75a65f080858e4313fe3db415`. Escopo local sintético; nenhuma alteração de flags de produção, visibilidade GitHub, push, CI remota, deploy ou aceite operacional.

## Investigação e correção

O timeout anterior ocorreu após `REAL_OIDC_JOIN_AND_MANIFEST_PASS`, em uma rodada na qual o frontend era reiniciado entre perfis. O HTML prerenderizado de `/learn/offline` tinha 36 referências distintas pela regex anterior, 15 com barra invertida final proveniente de escapes JSON/Next Flight. A prova HTTP em frontend estável confirmou redirecionamento dessas URLs a recursos válidos e instalação do worker anterior; portanto, não atribuir causalidade definitiva ao escape. Em `public/sw.js`, delimitar a barra invertida elimina requisições redundantes: 21 caminhos, todos presentes no build. VERSION incrementada para v0.14.0-c43-3. Permanecem as regras fail-closed: recursos obrigatórios precisam existir antes de skipWaiting, nenhum cache de domínio, e preservação do cache anterior se instalação falhar. Não houve mudança de esquema, contratos de API, dependências ou versão de produto.

Dois testes de lifecycle em VM: deduplicação de caminhos escapados e rejeição da instalação quando um chunk real falta. Novo teste positivo falha contra o worker antigo (`Offline reader asset unavailable`), prova de controle negativo; 773/773 aprovados no worker corrigido. Harness de integração com polling delimitado de controller e diagnóstico de registros/cache sem dados acadêmicos. Lint, TypeScript, build de produção e contrato V92 aprovados. Logs `/tmp/ramuvi-offline-{fix-unit,fix-lint,fix-type,fix-build,negative}.log`, `/tmp/ramuvi-f182-contract.log`.

## Integração real

Servidor frontend local `3320` persistente durante os testes Maven, backend HTTP e PostgreSQL reais (provedor OIDC simulado), sem mocks nas APIs acadêmicas. SelectiveOfflineBrowserIT 1/1 Chromium: ingressou, manifesto V3, worker controlando antes/depois do download, leitura criptografada sem rede, guard de API legado (426) e preservação online, conflito de revisão e replay idempotente, revogação e remoção do pacote. AsyncActivityBrowserIT 2/2 (Chromium e WebKit). 9 unitários gateway também aprovados, Maven BUILD SUCCESS. Log `/tmp/ramuvi-offline-stable-it.log`. Causa do timeout anterior não demonstrada de modo isolado; não generalizar para Safari físico.

Playwright dirigido na stack de regressão: `offline-journeys.spec.ts` e `pwa-upgrade-recovery.spec.ts`, excluído apenas cenário que escreve na sessão para não competir com rodada integral; contexts distintos, dois motores, 31 PASS, 17 SKIP condicionais, 0 FAIL (48 selecionados). Valida atualização segura, preservação de rascunho, IndexedDB/WebCrypto, isolamento de contas, expiração, quota, troca de revisão, mídias e acessibilidade. Skips por limitações explícitas de engine/fixtures; iPhone/Android físicos não validados. Log `/tmp/ramuvi-f182-pwa-targeted.log`.

## Matriz ampliada

Stack sintética local, PostgreSQL oficial (perfil CI padrão), flags adicionais exclusivamente nos cenários próprios. Backend health e meta HTML do frontend reportam SHA `f182d2b0afd376f75a65f080858e4313fe3db415`; build estável e um worker serial. 692 casos selecionados excluindo os perfis específicos, com logs em `/tmp/ramuvi-f182-core.log` e artefatos na pasta indicada em `/tmp/ramuvi-f182-regression-path`. Registrar contagem final e perfis apenas após encerramento; não somar execuções sobrepostas.

Resultado: Chromium integral 337 PASS + 9 SKIP de 346; início WebKit 4 PASS e uma interrupção deliberada. Rodada core: 341 PASS, 9 SKIP, 1 interrompido, 341 não executados, zero falhas concluídas. Interrompida após Chromium para limitar a duração desta rodada e permitir perfis de flags; não equivale a aprovação integral. Com o ensaio dirigido da PWA no mesmo SHA e perfil padrão, deduplicando por projeto, arquivo, linha/coluna e título, 350 PASS + 24 SKIP distintos de 692; restam 318 testes, todos WebKit (incluindo o interrompido). Não somar os 31 PASS dirigidos como novos casos indistintamente.

Perfis adicionais (mesmo SHA no frontend/backend): Teams OFF 2/2 e ON 2/2, rascunho interativo 24/24, publicação 6/6 e composição com publicação 2/2. 36 aprovações em instâncias de perfis, sem falha. F182_BROWSER_RESULT=1 por interrupção controlada da matriz core, não por falha concluída. Todos os processos próprios e banco sintético encerrados.

## Retomada verificável

Evidências locais preservadas em `$HOME/.cache/ramuvi-evidence/f182d2b.l6faaJoO/`: `sha.txt`, `core-catalog.txt`, `completed-core-tests.tsv`, `remaining-core-tests.txt`, `remaining-core-verified.txt` e logs. `playwright test --list --test-list ...` confirmou exatamente 318 casos/53 arquivos; não é lista de falhas, é lista de cobertura ainda pendente. Retomar sobre o mesmo código de aplicação/testes e perfil sintético padrão, com SHA conferido em ambos os artefatos e uma nova base de dados de QA, sem usar infraestrutura real. Com o stack local pronto e as variáveis E2E ajustadas:

```bash
cd frontend
npx playwright test --test-list "$HOME/.cache/ramuvi-evidence/f182d2b.l6faaJoO/remaining-core-tests.txt" --workers=1 --reporter=list
```

Essa seleção não comprova que os testes restantes passaram. Revisar eventuais mudanças de fonte/fixture e impactos de dependências antes de reutilizar evidências; se a revisão de aplicação mudar, reavaliar cobertura. Não iniciar execução em segundo plano sem nova autorização. Gate integral, revisão independente, carga longa e WAN, offsite real, piloto físico e aceite operacional continuam pendentes. Imagens pareadas da revisão anterior não equivalem às imagens desta revisão. 60 gates PENDING e NO-GO permanecem. Sem push/CI/deploy.
