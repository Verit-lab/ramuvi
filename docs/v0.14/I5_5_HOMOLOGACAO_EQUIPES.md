# I5.5 — Homologação integrada de equipes

04/12/2026. Base 08e6df07, PR #212. Validação local isolada da candidata; não constitui aprovação da release ou ativação de Teams.

## Evidências

- Backend: 365/365 unitários e 41/41 testes de integração selecionados, incluindo autorização, projeção, gabarito, concorrência, formação e ledger. PostgreSQL 17 em Testcontainers.
- V91→V92: preservação exata das linhas de equipes ativas e arquivadas, vínculos e ledger com estorno. Dados inconsistentes entre sessões rejeitados pela migração transacional; V91 e dados originais permanecem. V90→V92 também passou. Sem alteração do schema.
- Frontend: 745/745 unitários, TypeScript, format:check, build de produção. Corrigido contraste insuficiente de nomes no drawer de grupos (axe 1,51:1 no claro): cor fixa substituída por token semântico. 12/12 Playwright com API/WS simulados (I5.2b–I5.4), com axe-core A/AA nas superfícies Teams, placar, Learn e projetor; sem violações nas superfícies auditadas na execução final. Auditoria automatizada parcial, não certificação WCAG integral.
- Fluxo sem mocks com PostgreSQL isolado, API Java e frontend Next em modo produção local: 2/2 Chromium/WebKit com flag ON, 2/2 com flag OFF. Teach, Learn por código e projetor em contextos separados; formação via API, edição de identidade e modos de projeção pela UI, XP, transferência, desconexão/reconexão e encerramento. OFF preserva Organização e Ranking legados, API Teams 404, sem cartão no Learn. Reinício no mesmo banco isolado. Não valida provedor OIDC real, equipamentos físicos ou ambiente VPS.
- Na execução inicial em dev, Chromium passou e WebKit registrou erro de console de socket encerrado antes do handshake apesar das asserções funcionais passarem. Sem suprimir o erro no teste; repetido no build de produção, ambos passaram. Causa exata não isolada; ciclo de efeitos de desenvolvimento é hipótese, não conclusão.
- Total da última rodada por suíte: 365+41+745+12+4 = 1167 testes aprovados, sem somar reexecuções.

## Carga de Teams (loopback, não benchmark de produção)

Cada cenário abre 15, 30 ou 60 sockets participantes e um projetor; professor autenticado via HTTP; 3/6/12 equipes de cinco membros; lança um lote de XP, confirma projeção agregada e consulta privada concorrente por participante. Todas as respostas corretas e segregadas. Métricas de duas rodadas:

| Participantes | Lote ms A/B | p95 leitura ms A/B | Máximo ms A/B | Fluxo ms A/B | Frames A/B |
| --- | --- | --- | --- | --- | --- |
| 15 | 103/133 | 24/53 | 24/53 | 133/190 | 32/32 |
| 30 | 62/73 | 22/17 | 22/25 | 85/99 | 62/62 |
| 60 | 69/80 | 42/24 | 45/28 | 116/109 | 122/122 |

Medição pontual em máquina local, Java/DB/cliente em loopback. Não inclui coalescência de 500ms do cliente, latência WAN, carga de várias turmas, hardware da VPS, rede institucional ou stress sustentado. Não estabelece SLA nem limite de produção. Não observamos evidência que justifique trocar a arquitetura neste momento; oscilação de cartão em bursts e concorrência prolongada ainda precisam de medição.

## Reproduzir

- Backend: `mvn -B -o -Dit.test=SessionTeamsHttpIT,SessionTeamsV91UpgradeIT,SessionTeamsMigrationIT,SessionTeamFormationIT,SessionTeamScoreSnapshotIT,SessionTeamsDisabledIT,RealtimeConcurrencyIT,ProjectorAccessIT,ParticipantAnswerKeyIT,ManualGroupsIT verify` na pasta backend.
- Frontend: `npm test`, `npm run typecheck`, `npm run format:check`, `npm run build`.
- Browser: `npx playwright test learn-own-team.spec.ts arena-teams-projector.spec.ts teach-mobile-top-nav.spec.ts --grep 'I5\\.[234]'`.
- Real: iniciar stack de teste descartável em loopback, apontar E2E_FRONTEND_URL/E2E_API_URL e credencial sintética; executar `E2E_TEAMS_INTEGRATED=on npx playwright test teams-integrated-real.spec.ts` com APP_SESSION_TEAMS_ENABLED=true; repetir com off e flag false. O teste real é opt-in e não acessa produção. As três cargas fazem parte de SessionTeamsHttpIT.

## CI e decisão

CI da base 08e6df07, run 47426445611, novamente falhou em aproximadamente 3 s nos dois primeiros jobs, arrays steps vazios; logs ausentes e E2E pulados. Não há evidência da causa; não alterar workflow para contornar. CI do próximo SHA exige verificação. Ainda pendem suíte integral IT/E2E da CI, execução prolongada/múltiplas turmas, OIDC real, Figma/aceite físico, auditoria visual integral e eventual homologação na VPS. Lousa segue piloto independente. Não há merge, release, deploy ou flag alterada em ambiente compartilhado. GO para correções/validação subsequente; NO-GO para release.
