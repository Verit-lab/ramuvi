# I06.4 — Governança, regressão e preparação de release

06/12/2026. Base `266fca6c`. Escopo exclusivamente local, dados sintéticos, sem CI remota, push, mudança de visibilidade, tag, release ou deploy. Não substituir os 60 gates pelo resultado de scanner ou de testes dirigidos.

## Plano e execução

1. Caracterizar risco residual da imagem PostgreSQL; preservar major, minor, distribuição, locale, UID, entrypoint e volume. Avaliar alternativa com scanner idêntico, teste de inicialização, reaproveitamento de volume e restore. Manter adoção opt-in e decisão de produção separada.
2. Rodar catálogo E2E com flags padrão, registrar falhas, corrigir defeitos reais e alinhar contratos de teste somente quando houver documentação anterior e teste substituto equivalente. Revalidar casos dirigidos nos dois motores; matriz integral no SHA final continua gate obrigatório.
3. Conferir aceites, evidências e bloqueios operacionais; não preencher identidade, data ou aprovação fictícias.

## Evidência PostgreSQL

Imagem oficial `postgres@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73` (17.12 Alpine) com 101 ocorrências na base Trivy de 06/12/2026 13:05:18Z. Candidata `infra/postgres/Dockerfile`: atualização de pacotes Alpine, instalação de su-exec e substituição explícita da chamada gosu no entrypoint, com guardas de build. A imagem local `ramuvi-i064-postgres:experiment`, ID `sha256:897cf87544650b191a4647a9b3a3dd06832d4395e67f7681361d10ee822e1556`, teve zero ocorrências reportadas (46 pacotes Alpine). Não é certificação. Pin da imagem base; APK móvel não garante rebuild byte a byte. Logs `/tmp/ramuvi-i064-pg-build.log`, `/tmp/ramuvi-i064-pg-compat.log`, relatório `image-postgres-i064.json` no diretório temporário de ferramentas I06.3.

- Volume sintético criado com a imagem oficial, aberto na candidata após parada; PID1 UID postgres, versão e collation preservadas, ordenação `Zebra, ação, Árvore`, dados/índice e dump/restore em novo volume confirmados. `PG_COMPAT_REUSE_VOLUME_RESTORE_PASS`.
- `POSTGRES_IMAGE` opt-in em compose.yaml; sem variável, mantém postgres:17-alpine. Construção local: `docker build -t ramuvi-i064-postgres:experiment infra/postgres`. Configuração: `POSTGRES_IMAGE=ramuvi-i064-postgres:experiment docker compose config --quiet`. Não aplicar a volumes reais nem usar tag experimental em produção sem revisão operacional e evidência pareada.
- Reexecução de recuperação cifrada com a candidata: Flyway V92, hash de mídia, rejeição de chave errada e adulteração, dump e restore aprovados. `ENCRYPTED_RECOVERY_LOCAL_PASS=1 ... DESTINATION=LOCAL_EMULATION`, `/tmp/ramuvi-i064-encrypted.log`. Offsite real, custódia, RPO/RTO e restore representativo seguem pendentes.

## Regressão e correções

Baseline de aplicação `303d10ac` (HEAD `266fca6c`, documentação apenas), flags padrão, PostgreSQL sintético: catálogo 692 testes selecionados. Rodada interrompida deliberadamente para corrigir defeitos: 251 aprovados, 7 falhas, 8 skips, 1 interrompido, 425 não executados. Log `/tmp/ramuvi-i064-core.log`. Não é regressão integral concluída.

Revisão `940da96f`: contraste do item selecionado em gerenciamento (6,74:1 abaixo do critério AAA do projeto); QR ampliado agora usa gerenciador de modais e scroll lock existente, foco inicial, inert, Escape apenas no topo e retorno ao acionador; foco explícito no fechar do visualizador nativo de imagem. Testes alinhados ao layout Arena opção D (3 linhas, alvo dinâmicas >=58px), tablist manual roving tabindex, cabeçalho global compacto em uma linha e handshake AUTH_OK + RUNTIME_SNAPSHOT. Asserções de acessibilidade e comportamento preservadas/ampliadas, não apenas removidas.

Revalidação `940da96f`: 8 Chromium passaram; auditoria WebKit escura encontrou contraste 6,57:1 no seletor e tentativa de acessar menu recolhido; 1 falha, 1 interrupção, 6 não executados. Log `/tmp/ramuvi-i064-recheck.log`. Revisão `02b4d392` usa token primário no rótulo e abre o menu compacto antes de auditar as dinâmicas. TypeScript, ESLint, unitários 771/771 e build de produção passaram na revisão `02b4d392`; logs `/tmp/ramuvi-i064-final-{typecheck,lint,unit,build}.log`. Backend main/POM idênticos à revisão `303d10ac`; evidências Java anteriores reutilizadas, não repetição integral. Frontend e backend do ensaio identificam revisões distintas explicitamente. Contrato V92 preservado, verificador NO-GO, sem migrations.

Revalidação em `02b4d392`: 13/16 aprovados (Chromium 8/8; WebKit 5/8). Falhas WebKit: auditorias clara/escura no nome acessível do checkbox de presença e MOB16 no `arrowBelow` (seta do card acima do fim da metainformação). Log `/tmp/ramuvi-i064-final-targeted.log`. Não relaxar essa asserção até análise de geometria. Revisão `37f6011b` acrescenta nome acessível por aluno e estado, sem alterar controles; typecheck, lint, 771/771 unitários e build aprovados, duas auditorias WebKit clara/escura aprovadas (2/2), logs `/tmp/ramuvi-i064-label-{typecheck,lint,unit,build,targeted}.log`. Revisão final não teve reexecução integral de todos os casos dirigidos nem matriz flags. MOB16 segue falha não resolvida; não consolidar rodadas distintas como 15/16 aprovados no SHA final. Stacks sintéticas próprias encerradas. Três commits incorporados por fast-forward à branch local de integração.

## Aceite e decisão

Template `RELEASE_ACCEPTANCE_TEMPLATE.json` preservado: 60 PENDING, NO-GO, sem identidade/data de aprovador. Evidências locais não autorizam mudança de estado automaticamente. Ainda necessário: regressão integral dos 692 casos selecionados e perfis de flags/opt-ins no SHA final; revisão independente e CI no final; reconstruir/varrer imagens pareadas; carga sustentada 30min/4h e métricas SQL/CPU/WAN; prova de backup externo, custódia, restore e rollback representativos; piloto físico iOS/Android/VoiceOver/rede/projetores/docente; decisões LGPD/PI, aprovação do titular e autorização operacional. ADR-0104 continua proposta, ADR-0053 vigente; isolamento institucional não implementado. Figma não alterado nesta fatia, pois correções de comportamento e contraste mantêm a interface aprovada. Notion consultado; atualização do plano separada do aceite.

Nenhum push, merge para main, deploy, alteração de visibilidade ou CI remota. I06.4 permanece em validação, I07 condicionado aos gates aplicáveis.
