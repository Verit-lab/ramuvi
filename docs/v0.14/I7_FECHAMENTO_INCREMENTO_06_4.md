# I06.4 — Rodada complementar de fechamento

06/12/2026. Base 20997848, escopo local e dados sintéticos. Status NO-GO; este relatório não é um aceite operacional.

## MOB16 e revisão visual

Reprodução real no WebKit: em 320px após resize, o botão media 203,6875px e o footer extrapolava 50,5px. Após 500ms continuava incorreto; cold reload continha o footer (folga 17px). Diagnósticos `appearance`, `height:auto`, `container-type`, `contain` e stretch; somente `height:auto` + grid com `align-items:start` resolveu também o tamanho do card na coluna única. Tentativas a93ab50e e de99b020 não resolveram; mudanças estruturais descartadas em 961d3d6d. Desktop e DOM original preservados. MOB16 mantém asserção original e acrescenta contenção footer/arrow/action. Catálogo integral 14/14 (7 Chromium + 7 WebKit) em 961d3d6d, inclusive todos breakpoints e temas previstos. Logs `/tmp/ramuvi-mob16-probe.log`, `/tmp/ramuvi-closeout-mob16.log`.

## Testes locais e perfis

- Maven verify em a93ab50e: 391/391 unitários e 426/428 IT, dois skips opt-in; sem falhas. Backend main, POM e testes idênticos em 961d3d6d. 115/115 scripts de release, contrato V92 e Compose padrão/opt-in aprovados. Frontend em 961d3d6d: lint, typecheck, format:check, 771/771 unitários, build e npm audit sem apontamentos. Depois, somente testes alterados em f775e7d6 e 5c07c586; typecheck/lint do frontend e testes dirigidos confirmados. Gate padrão total 1.703 aprovações sem somar repetições; não é uma única rodada integral no SHA final.
- Navegadores em frontend 961d3d6d e backend 303d10ac (mesmos fontes de aplicação backend; identidade distinta declarada), PostgreSQL experimental: catálogo 14/14; regressão dirigida 14/14; Teams OFF 2/2 e ON 2/2 (ON concomitante com flags interativas de rascunho); perfil rascunho/interativo 20/24 inicialmente; publicação 6/6; composição adicional com publicação 2/2. Quatro falhas do rascunho (dois motores) eram texto de compartilhamento anterior e fixture de handshake sem RUNTIME_SNAPSHOT. Test-only 5c07c586 corrige asserção textual e preserva revogação/privacidade e autenticação por conta. Reexecução 4/4 com mesmo binário de aplicação, em stack isolada. 64 instâncias de testes por perfis selecionados aprovadas em rodadas separadas; não é 64/64 numa execução única nem substitui a matriz integral de 692. Logs `/tmp/ramuvi-closeout-{mob16,targeted,teams-off,teams-on,feature-draft,feature-publish,feature-i52,fixture-retest}.log`.
- Opt-ins Java: AsyncActivityBrowserIT 2/2 (Chromium/WebKit, HTTP e PostgreSQL reais, provedor OIDC simulado); SelectiveOfflineBrowserIT falhou pelo timeout externo do fixture (line 135, `browser fixture finished` false), chegou ao marco REAL_OIDC_JOIN_AND_MANIFEST_PASS (observado no log do container). O frontend foi reiniciado entre perfis e a carga local não estava isolada; não atribuir causa definitiva nem aprovar offline. Reexecutar com frontend estável e coletar etapa exata, sem aumentar timeout indiscriminadamente. Log `/tmp/ramuvi-closeout-optins.log`. Todos processos próprios encerrados.

## Carga sustentada: instrumento e smoke

Commit f775e7d6, somente SessionTeamsHttpIT. `RAMUVI_TEAMS_SOAK_SECONDS` opt-in 0 ou 10..14400, padrão 0 mantém CI rápida. Duas turmas de 60 e ondas de leitura do estado privado com pausa de 5s; conserva assertions de escopo, ranking, encerramento, autenticação, timeouts e rejeição de vazamento. Contadores agregados pg_stat_database da base sintética, incluindo preparação/finalização, não atribuição por consulta. Smoke 30s: 6 ondas por turma, 360 amostras cada (720 total), p50/p95/p99 40/76/90 e 42/81/91ms, wall 30009ms; CPU JVM compartilhada 2970ms e heap amostrado pico 227409248 bytes (~217MiB), GC delta 0. Não somar métricas JVM coincidentes. PostgreSQL delta 3960 commits, 0 rollbacks, 107 blocos lidos, 306014 hits, 278150 tuplas retornadas, 246735 buscadas, 0 temp bytes e deadlocks. Counters cumulativos (podem sofrer atraso de publicação), não contagem de consultas nem SLA. 9 unitários gateway + 1 IT dual aprovado. Log `/tmp/ramuvi-closeout-soak.log`.

Rodadas longas ainda NÃO executadas. Executar em máquina/stack isolada, sem outros benchmarks concorrentes e com observação de memória/CPU e SQL; manter evidências e registrar carga/erros. Comandos no backend, um por rodada:

```bash
RAMUVI_TEAMS_SOAK_SECONDS=1800 mvn -B -ntp -Dtest=SessionRealtimeGatewayResilienceTest -Dit.test='SessionTeamsHttpIT#twoConcurrentClassroomsOfSixtyKeepPrivateAndPublicProjectionsIsolated' verify
RAMUVI_TEAMS_SOAK_SECONDS=14400 mvn -B -ntp -Dtest=SessionRealtimeGatewayResilienceTest -Dit.test='SessionTeamsHttpIT#twoConcurrentClassroomsOfSixtyKeepPrivateAndPublicProjectionsIsolated' verify
```

Este perfil mede refresh privado de equipes e isolamento, não todas as operações da Arena, nem rede WAN, carga de escrita sustentada, timeout de sessão real ou SLA. Perfil completo e SLOs precisam ser aprovados com o operador.

## Imagens e segurança

Archive limpo 5c07c586d274f932d2f4f0c3f605c80fdb7e716d; builds Docker locais linux/amd64 com SHA pareado, runtime `arena`. Frontend `sha256:f7d66e8c481e9eb53919e63e3dbc5808db0da395498109ca9a69aa434a1a2f81`; backend `sha256:9b384b930729db9da7e4569c0c9534826f17ac57ac2b0656e5977de1a233c711`. Trivy v0.76.2, base anterior I06.3, offline: zero apontamentos em frontend (19 pacotes Alpine, 23 node-pkg) e backend (73 Alpine, 243 JAR). Relatórios image-frontend-closeout.json e image-backend-closeout.json no diretório temporário de ferramentas, log `/tmp/ramuvi-closeout-image-scan.log`. Não é ausência garantida de vulnerabilidades. PostgreSQL endurecido anterior continua opt-in, não adotado em produção. Imagens não publicadas.

## Gates residuais e próximo passo

- Reexecutar offline opt-in com servidor frontend de vida independente, registro de etapa e evidência; regressão integral no SHA definitivo (incluindo todos os perfis CI) e revisão independente. Testes dirigidos não substituem matriz completa.
- Carga de 30min/4h e WAN ainda pendentes; não extrapolar smoke de 30s.
- Offsite real: não usar VPS primária como destino independente. Necessários destino remoto autorizado, chave pública age da custódia separada, política de retenção/RPO/RTO, backup sintético e restauração em ambiente isolado, conferência marcador, dump e mídia. Não transmitir backup real nem criar chaves de custódia sem autorização. Ensaio local anterior continua aprovado, mas não equivale a recuperação externa real.
- 60 gates PENDING preservados; aceite físico, LGPD/PI, aprovação operacional, ADR-0104 (proposta) e CI ainda bloqueiam lançamento. CI anterior bloqueada por billing; nenhuma mudança de visibilidade/push, nenhum deploy/tag/release. Não avançar para I07 até decisão de aceite.
