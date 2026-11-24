# Gate de navegadores v0.12.4: evitar timeout de apt no GitHub Actions

**Diagnóstico do run 45318868668:** jobs E2E cancelados após 35m e 25m no passo `npx playwright install --with-deps chromium webkit`. As dependências do Ubuntu/Noble no runner foram baixadas lentamente; os testes não iniciaram. Backend e frontend passaram. A causa não pode ser classificada como falha de produto.

**Mudança:** preparar browsers Chromium/WebKit pela imagem oficial do Playwright `mcr.microsoft.com/playwright:v1.62.1-noble` (mesma versão do lockfile), em vez de baixar centenas de pacotes apt a cada execução. As aplicações e migrações continuam rodando em `docker compose` e os mesmos testes, projetos, exclusões, retries e gates obrigatórios continuam ativos. `scripts/ci/run-playwright.sh` executa o Playwright no container em `--network host` (runner Linux) com bind mount do checkout e apenas as variáveis de conta de teste. As portas de backend e frontend permanecem vinculadas a loopback no host; não há exposição de serviços na rede da organização.

**Segurança:** container de teste roda no runner efêmero e recebe somente credenciais sintéticas da CI; nenhum token de produção ou acesso à VPS é fornecido. O volume do checkout é montado RW apenas para relatórios e artefatos. O script e a imagem não substituem a inspeção dos testes.

**Validação:** `bash -n scripts/ci/run-playwright.sh` aprovado. `docker manifest inspect mcr.microsoft.com/playwright:v1.62.1-noble` confirmou imagem para amd64/arm64. A aprovação completa depende de executar os jobs de E2E na CI; não declarar verde antes disso.

**Rollback:** reverter esta PR e restaurar `npx playwright install --with-deps`; sem migração de banco, sem alteração de runtime em produção.
