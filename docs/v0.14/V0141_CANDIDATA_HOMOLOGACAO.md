# v0.14.x — Candidata preparada para homologação

07/12/2026. Revisão de aplicação `215a57182f5359df7268f8f975200eee9acb2af1`, branch `feat/v0141-institutional-entry-refinement`. Escopo: preparação e staging de imagens, não implantação. Não alterar versão formal 0.14.0, integração principal, visibilidade do repositório ou aceite global NO-GO. I01–I05 funcionais conforme V0141_I02_REMOCAO_SEGURA_CHECKPOINT.md; seis requisitos de segurança com evidência parcial ainda bloqueiam ativação da vinculação. Sem mudança de código ou de dependências nesta etapa.

## Gate técnico local integral

`RAMUVI_BUILD_SHA=$(git rev-parse HEAD) scripts/release/verify-v0.14-local.sh` em árvore limpa no SHA acima: exit 0, 444,76 s. 115 testes de scripts, 395 unitários Java, 449 IT PostgreSQL (451 selecionados, 2 opt-in ignorados), 773 frontend; 1732 aprovados, zero falhas. npm ci/audit 0 vulnerabilidades conhecidas; postinstall de unrs-resolver bloqueado pela allowlist, preservada. Lint, format:check (escopo configurado), TypeScript, build, contrato V92 e Compose padrão/produção aprovados. Log `release-evidence/v0.14-local-215a57182f53-20261207T030402Z.log` e `/tmp/ramuvi-v0141-candidate-gate.log`. Não confundir com gate completo de publicação, CI remota, navegador integral ou teste de provedores reais.

## Artefatos pareados

Build Docker a partir de `git archive` do SHA exato, sem arquivos não rastreados. Frontend `INTERNAL_API_URL=http://backend:8080`, `NEXT_PUBLIC_API_URL=http://localhost:8080` (browser usa origem local), grid-spotlight e `NEXT_PUBLIC_PREVIEW_BASIC_AUTH=true`, adequado ao proxy de homologação. Ambas linux/amd64, usuário arena, label revision exata. IDs locais e da VPS:

| Imagem | ID local SHA-256 | ID VPS SHA-256 |
|---|---|---|
| ramuvi-preview-backend:215a5718 | 9cc98f957b45801bad651691e4c17503421a7a3a435f58bf2571c134ba69cc78 | 5527ccd45e7e0f407ab67ace9cb0e0e44f8e02d0b96dc6d61333a8e536a97036 |
| ramuvi-preview-frontend:215a5718 | 2f1214f1aefc0766412a92a46276ae4fdf8acfe448912f1aecc6b71c6805329c | 5feb382ba4a27906a8326c711ed1b4cdb93227e92aec88225f831ad06fc49c82 |

Trivy 0.76.2 com bases locais atualizadas em 06/12/2026 (vuln 13:05 UTC; Java 00:58 UTC), scan offline e somente vulnerabilidades, zero conhecidas detectadas. Cobertura inventariada: backend 73 pacotes Alpine + 243 JAR; frontend 19 Alpine + 23 Node. Relatórios vinculados ao ID local. Sem nova varredura da imagem PostgreSQL existente ou garantia de ausência de vulnerabilidades. Versões das bases não substituem revisão de código ou pentest.

Stack isolada em rede Docker interna, PostgreSQL 17 sintético e flags OIDC/link OFF. 9 rotas acessíveis (/, /teach, /learn, /learn/conta, /learn/journeys, /learn/offline, /join, /sw.js, /manifest.webmanifest). Readiness pelo proxy com status/database UP e SHA exato; meta frontend 0.14.0+215a57182f53, Flyway V92. GET providers 404, link/status anônimo 401; não usar 401 como prova isolada de flag OFF (IT FlagOff valida rota). Recursos próprios encerrados. Logs `/tmp/ramuvi-v0141-candidate-package.log`, evidências privadas `$HOME/.cache/ramuvi-preview-215a5718.6KVztFRE/`.

## Staging VPS — aprovado, sem deploy

Transferência direta `docker save | gzip | ssh docker load` pela máquina local. A comparação literal dos IDs falhou inicialmente (Docker local 29.9.2 / remoto 29.9.3; causa da diferença não isolada). Verificação posterior comparou integralmente RootFS (diffIDs e ordem), Config, Os, Architecture e label revision: igualdade exata para ambas as imagens. Impressões SHA-256 da estrutura canônica: backend `0581ea1872d572da342b13e7eb049e7de8c73012b00725267d012958258348cc`, frontend `bafe6503187adf49a50de5898c4154c16448c7abdb3e4d57c168daa157ffed22`. Não afirmar IDs iguais. Arquivos Compose e IDs/StartedAt/Image de 8 contêineres (preview, produção e conexaosenac) iguais antes/depois. Preview continua `f182d2b0`, readiness UP, Basic Auth HTTP401. Antes do staging PostgreSQL V92, 0 sessões ativas, 88 GB livres. Logs `/tmp/ramuvi-v0141-stage-candidate.log` (comparação inicial falhou) e `/tmp/ramuvi-v0141-stage-verify.log` (exit 0). Não houve reinício, backup de dados reais ou alteração de configuração/flags.

## Implantação futura exclusivamente autorizada em homologação

Roteiro local `/tmp/ramuvi-preview-215a5718-deploy.sh` derivado do procedimento f182d2b0; sintaxe bash validada, NÃO executado. Guard `--confirm-preview-only`, IDs remotos fixados conforme tabela, lock exclusivo, checar serviços/volumes, flags OFF, V92 e zero sessões ativas; repetir preflight no momento da execução. Não usar se versão atual mudou. Backup local de configuração, DB e mídia, checksums, restauração do dump em contêiner isolado, contagens antes/depois; não é offsite cifrado. Só substituir tags backend/frontend do Compose override de preview, nunca tocar DB/produção. Verificar os nove caminhos, readiness/meta, saúde, worker PWA e Basic Auth; rollback automático de tags/configuração anterior se falha. Não executar restore destrutivo sobre banco ativo; se houver mudança de dados/schema não prevista, abortar e encaminhar. Aceite visual físico após implantação: landing/header, Teach, Learn, ingresso por código, jornada e Arena. Não habilitar Microsoft ou link nesta implantação.

Gates separados de ativação: 6 requisitos parciais da matriz 21 (7,13,14,19,20,21), registro Entra/Google autorizado, auth_time real nas duas provas, callbacks HTTPS, revisão de armazenamento/logs, consentimento/retenção, piloto físico e aceite humano. CI remota e release de produção não executadas. Candidata pronta e carregada na VPS, aguardando autorização explícita de troca dos contêineres de homologação. Sem novos incrementos funcionais.
