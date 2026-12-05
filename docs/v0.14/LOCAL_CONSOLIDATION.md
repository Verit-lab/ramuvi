# v0.14 — Consolidação local antes da auditoria remota

04/12/2026. Decisão do responsável: prosseguir com implementação, commits e validações na máquina autorizada, sem push ou execução de GitHub Actions durante os incrementos. Auditoria remota concentrada no fechamento da candidata. Isso substitui o bloqueio de avanço **de desenvolvimento** por ausência de CI; não substitui o aceite operacional nem permite declarar uma release aprovada.

## Base e disciplina de execução

- Base integrada local f2a7b3e7, branch integration/v014-teams-consolidation, V92. Preservar histórico; não rebasear ou alterar main, tags ou VPS. Não alterar flags compartilhadas.
- Causa externa comprovada antes da mudança de estratégia: anotações dos checks 145376012853/145376013279, run 47428718624, informam que os jobs não iniciaram por pagamentos recentes falhos ou limite de gastos. A execução não fornece resultado de teste. Não inferir qual causa de faturamento específica nem alterar billing.
- Um commit local por incremento, revisão de diff e teste direcionado. Antes do fechamento: SHA exato e árvore limpa, suíte integral local, E2E em stack descartável e evidência por gate. Se falhar, corrigir e reexecutar; não tratar teste omitido como aprovado.
- `scripts/release/verify-v0.14-local.sh` reúne o baseline técnico local (contrato/migrações, testes de release, Maven verify, instalação travada, npm audit, lint, testes, TypeScript, build, modelos Compose). Logs locais em release-evidence/ ignorados pelo Git. Não aciona GitHub, não gera tag, não publica e não representa aceite de navegador/operação. E2E e restauração são trilhas separadas.
- O workflow remoto já preparado localmente inclui testes reais Teams OFF/ON e regressão axe em Chromium/WebKit. O script de execução encaminha E2E_TEAMS_INTEGRATED para o container. Não acionado. O gate final de release v0.14 continua bloqueado por contrato operacional, sem relaxar os 60 gates de aceite herdados.

## Sequência de fechamento

| Frente | Critério para avançar localmente |
| --- | --- |
| I5 — Equipes | Evidência I5.5 preservada; suite integral/regressão local; carga sustentada e isolamento entre turmas ainda precisam de medição |
| I4.R5e | Homologar execução de atividade assíncrona com backend/DB reais; OIDC real é gate operacional separado; flags protegidas |
| I4.R5f | Uma semântica de conclusão entre JourneyService, JourneyStudyService e AchievementService; não alterar RETURNED nem reescrever progresso legado sem decisão; leitura sem escrita |
| I4.R5g/R5h | Auditar snapshots e imutabilidade da avaliação; refinamentos de UI restantes conforme planejamento |
| I6 | Revisar landing, conta, configurações, mensagens, estados, tokens C4.3 e nomenclatura D17; priorizar regressões, não redesenho indiscriminado |
| I7 | Consolidar regressão integral local, segurança/privacidade, acessibilidade, backup/restore/rollback e evidência de SHA; executar gates físicos/operacionais |
| Fechamento | Regularizar GitHub Actions e executar CI integral no SHA aprovado; resolver divergências. Só depois tratar merge, release e deploy conforme contrato |
| Lousa | Protótipo aprovado apenas como piloto; integração nativa separada, com autorização de escopo, flag OFF e contrato de segurança. Não atrasar v0.14 por expansão de produto não homologada |

Fonte de planejamento: Notion Ramuvi v0.14 — Identidade e Experiência Integrada, Rodada 02 (429f3eb198c3816187d8c1af5ca7ff12); docs/v0.14/I4_R5E_ASYNC_RUNNER_IMPLEMENTATION.md e I5_5_HOMOLOGACAO_EQUIPES.md. A decisão atual permite prosseguir localmente mesmo sem CI remota, mas não altera o requisito de autorização transacional da escrita acadêmica nem a necessidade de homologar o fluxo R5e antes de modificar a conclusão das Jornadas.


## Decisão de continuidade (04/12/2026)

Responsável aprovou reservar o redesign criativo da landing (comparador Professor × Aluno, parallax, motion e narrativa de marca) para v0.15. Na v0.14, apenas correções funcionais, textuais, de privacidade e acessibilidade da página existente. I6 não deve repetir redesign já realizado. Revisão visual/pedagógica do percurso e leitor de Jornada no Learn pelo responsável em ambiente VPS, depois da publicação autorizada; registrar feedback por evidência, sem presumir novas mudanças. Defeito funcional, segurança, regressão ou bloqueio de uso continua gate de v0.14; melhoria visual adicional não bloqueia por si só. Não interpretar a intenção de migrar para VPS como autorização de deploy/merge ou aceite integral antes de I7 e dos gates de release.
