# I7.1 — Baseline integral e recuperação

04/12/2026. Candidata de runtime 694fbb6cfcae3cc9e76c869c96568fa8c6a775f3. Árvore limpa no início. Sem push, GitHub Actions, alteração de main, flags compartilhadas ou VPS. Notion/Figma não atualizados nesta fatia. Este registro não substitui o aceite operacional.

## Escopo da Lousa

I5_ARENA_CURADORIA mantém o protótipo HTML/SVG local em design/arena-lousa. Não está integrado ao runtime e não foi promovido. A v0.14 permanece no escopo de consolidação; proposta de Lousa nativa em incremento v0.14.x separado, dependente de aprovação de escopo, autenticação contextual, um escritor, snapshots/limites, reconexão, testes de isolamento e flag OFF. A proposta de versão ainda não é compromisso aprovado pelo responsável. Landing criativa permanece reservada à v0.15 conforme LOCAL_CONSOLIDATION.

## Bloqueador encontrado e corrigido

rehearse-recovery.sh no PostgreSQL descartável migrou V1–V87, V89–V92, mas verify-backup.sh comparava COUNT(*) com o número do head: 91 != 92. A V88 é reservada pelo contrato da versão; não criar V88 fictícia, não editar migrações existentes, não reduzir controle a MAX(version).

O verificador agora compara a lista exata ordenada do histórico numérico bem-sucedido com os arquivos Flyway registrados até o head solicitado, rejeitando head não registrado, duplicatas, ausências, versões inesperadas e histórico com falha ou não numérico. Aceita V86 histórico completo e V92 com lacuna intencional. Verifica contratos persistentes de disponibilização (V89), proveniência de credencial (V90), equipes/XP (V91) e constraints/órfãos de escopo (V92), além dos controles anteriores. Não equivale a validar todo checksum Flyway armazenado contra os binários ou testar todas as regras de negócio em banco populado. Cinco novos testes com Docker simulado exercitam o gate de histórico; dois testes anteriores de readiness reexecutados.

## Evidência real de recuperação

- Primeiro drill: NO-GO com mensagem de 91 vs 92; containers removidos.
- Segundo drill: RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=92 DATA_SYNTHETIC_RESTORED=1 MEDIA_SYNTHETIC_RESTORED=1. Dump custom, checksum, restauração em container sem rede, esquema e marcador sintético, mídia e metadado com bytes comparados. Usa script real de restore apenas no projeto descartável. Sem cópia de dados pessoais/produção.
- SHA-256 do JAR v0.14 usado nos ensaios: 6b8b0f65a187d99808c734f1127597cac5f1c72e27d76c97f43357b4c6a3d6b3. Mesmo hash do JAR reconstruído pelo Maven verify integral depois do ensaio. Identidade de build em runtime não atestada na VPS.
- Rollback binário: arquivo previamente disponível com rótulo 0.13.7 continha V87; rejeitado como referência. Reconstituído artefato 0.13.7 a partir de git archive da tag local v0.13.7-rc.5, dce5e5cadba855a42c3002967ac4e68d9096f56b, Maven offline, schema V86 exato. SHA-256 d870d148a26816d64dec996e74dca254e2ae1cebcc0c6e6d37520b89339d1058. A tag não prova ser o binário efetivamente implantado.
- Novo rehearse-v0137-v014-rollback.py exige confirmação sintética, artefatos e suas versões/linhagens exatas; cria apenas DB exclusivo com nome aleatório, loopback, credenciais descartáveis e diretório temporário. Old API 0.13.7/V86 ready, fixture 1 turma/1 aluno/1 matrícula/1 presença/1 conta/2 eventos XP com reversão e saldo zero, backup V86 SHA-256, upgrade V92 preservou registros e revogou token vinculado sem proveniência pela V90, restaurou V86, validou ausência de estruturas novas e reiniciou API antiga. ROLLBACK_V92_TO_V86_OLD_BINARY_READY=PASS. A restauração de V86 reintroduz o token anterior: rollback operacional deve manter acesso suspenso até invalidar sessões/credenciais conforme política e exigir nova autenticação. Escritas posteriores ao backup podem ser perdidas. Não demonstrou RPO/RTO reais, mídia da produção, recuperação cifrada/offsite ou rollback da interface publicada.
- age/age-keygen não encontrados nesta máquina. Não instalar ou usar chaves reais implicitamente. Testes de scripts simulam age/rclone; não comprovam cifragem efetiva nem recuperação externa. Gate final ainda bloqueado explicitamente em release-gate.sh para 0.14.0; precisa de contrato de recuperação aprovado antes de habilitação, sem suprimir os 60 gates herdados.

## Baseline técnico

Execução de scripts/release/verify-v0.14-local.sh iniciada no SHA 694fbb6: contrato V92 e 103 testes de scripts aprovados; Maven verify integral 365 unitários + 415 integrações PostgreSQL aprovados (417 contabilizados, 2 skips opt-in navegador); npm ci, npm audit 0 vulnerabilidades reportadas no momento, lint 0 erros/96 avisos, format:check, 746 unitários frontend, typecheck, build Next e os dois modelos Compose concluídos. Não confundir npm audit com ausência de vulnerabilidades do sistema. Avisos externos de metadados Maven e postinstall bloqueado não foram mascarados. O guard final recusou declarar TECHNICAL BASELINE PASSED porque a árvore foi modificada para corrigir o bloqueador durante os testes. Runtime e dependências não mudaram neste incremento; o JAR é bit a bit idêntico. Exige repetição do gate no SHA final com árvore limpa. 7 testes direcionados de verificador passaram após a correção (2 já incluídos nos 103; 5 novos).

Logs: /tmp/ramuvi-i7-baseline.log, /tmp/ramuvi-i7-history-tests.log, /tmp/ramuvi-i7-old-build.log, /tmp/ramuvi-i7-rollback.log; release-evidence/i7-694fbb6/recovery-drill.log e recovery-drill-r2.log (ignorados pelo Git).

## GO/NO-GO

GO para continuar auditoria local. NO-GO para publicar. Não assinar gates pendentes ou presumir homologação física. Próxima fatia I7.2: contrato de recuperação cifrada e evidências da estação de recuperação, política de invalidação pós-rollback, auditoria de autorização contextual/privacidade e integração real, WCAG/manual, carga/reconexão, critérios formais V92 e execução do gate integral no SHA final. Aceite do responsável, HTTPS/OIDC real, piloto em dispositivos físicos, CI remota e deploy permanecem separados.

Complemento: os dois grupos opt-in foram executados separadamente após o build final: AsyncActivityBrowserIT 2/2 Chromium e WebKit + SelectiveOfflineBrowserIT 1/1, OIDC sintético, PostgreSQL real, sem falhas. Log /tmp/ramuvi-i7-browser-final.log. Não equivale à suíte E2E completa ou provedor externo. Total de 1.637 casos distintos aprovados entre rodadas (365+415+746+108+3). O conjunto integral de scripts ainda precisa ser repetido após a correção; os cinco novos e dois regressivos passaram individualmente. Nenhum serviço temporário de produção foi alterado.
