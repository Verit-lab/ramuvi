# Estabilização da release v0.14.0 — 09/12/2026

## Diagnóstico e correções

Base 46403072, PR #215. CI 48268803798: HTTP 429 do Maven Central durante build Docker. CI 48209810260: crash nativo do Chromium (SIGSEGV) com 365 aprovados, 9 skips e 1 flaky; não é prova de regressão do tema. Mantida reprovação de flakiness. Job backend produz JAR após Maven verify; upload/download no mesmo workflow, revisão exata e SHA-256 conferidos antes do build e no container. CI usa override Compose e estágio ci-runtime; produção mantém estágio padrão compilado da fonte. Duas invocações Chromium com processos distintos (mesmo filtro, 207+168=375, conjuntos disjuntos verificados por --list). Shard 2 ainda executa se shard 1 falhar; falha continua reprovando o job. Relatórios e resultados com diretórios separados, evidências WebKit I10.1/I10.2 incluídas.

## Gate e recuperação

Contrato V92 preserva V88 reservada. Gate final suporta 0.14.0, exige main limpa/sincronizada, CI exata e aceite privado GO com todos os gates herdados e seis específicos v0.14; primeiro upgrade exige backup V86 e mídia. Checa identidade frontend/backend e histórico Flyway exato. Template público permanece NO-GO. Não autoriza deploy.

Evidências locais: 118/118 testes dos scripts; contrato V92; gate final sem aceite recusado; build Docker padrão e CI aprovados; checksum do JAR CI igual ao arquivo de origem no container, usuário arena. JAR local empacotado da base 46403072 para ensaio, SHA256 6cd36b903789e896dbe56d187ca390690b043753673bec92388c66a4b481c4a0. Não confundir com artefato final aprovado pela CI. JAR da produção 0.13.7/V86, copiado em leitura, SHA256 6abe66c175a7ee27239dfb6b1b9cd40d2305223ebe68d9a5ffd329ccad018522. Ensaio sintético V86→V92→V86 preservou fingerprint acadêmico; após restore reaplicou invalidação equivalente à V90 antes de reiniciar binário antigo e conferiu que os tokens vinculados revogados não voltaram. Não houve restauração de produção. Logs /tmp/ramuvi-v014-release-tests.log, /tmp/ramuvi-v014-credential-safe-rollback.log, /tmp/ramuvi-v014-final-refusal.log, /tmp/ramuvi-v014-ci-image.log e /tmp/ramuvi-v014-source-build.log.

## Aceite ainda pendente

- CI completa do novo SHA e revisão/merge do PR; CI da main no SHA definitivo.
- Candidata consolidada na homologação, piloto físico Safari/iPhone, Android/PWA, projeção e acessibilidade. Testes sintéticos não substituem aceite físico.
- Varredura das imagens finais; auditoria de autorização, flags institucionais e Teams. Manter flags sem aceite OFF.
- Backup V86 de banco e mídia, recovery point cifrado e externo, restauração na estação autorizada e RPO/RTO medidos; preservar chaves sob custódia. Ensaio sintético anterior não prova recuperação externa.
- Rollback operacional: suspender tráfego e escritas, preservar estado pré-upgrade e eventos posteriores, restaurar V86 isoladamente, invalidar credenciais/sessões conforme política revisada antes de reabrir tráfego, validar autenticação e reconciliação. Não executar downgrade binário sobre V92.
- Aceite formal do responsável e gate final. Sem merge forçado, alteração de produção, ativação de flags ou tag.

## Correção do gate frontend

CI 48285019526, SHA 86dfec54: 774/775 testes frontend, um erro em release-metadata.test.ts por expectativa textual da antiga trava incondicional. Corrigido teste para verificar seleção do contrato V92, migrações, backup V86, aprovação operacional, CI vinculada ao SHA, identidade frontend e todos os gates herdados mais seis novos. Sem supressão ou alteração do gate operacional. Reexecução local integral frontend: 775/775, lint, typecheck, format:check e build aprovados. Logs /tmp/ramuvi-v014-frontend-followup-*.log. CI remota da correção ainda precisa confirmar o resultado.
