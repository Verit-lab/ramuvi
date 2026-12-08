# I5.3 — Placar coletivo no Teach e projetor

04/12/2026. Base af730dd0, PR #212. Implementação D8 / ADR-0099, flag APP_SESSION_TEAMS_ENABLED permanece OFF. Nenhum schema ou dependência nova.

## Contrato de produto e privacidade

- Com Teams ativo, a ferramenta Ranking passa a Placar. Equipes é o modo padrão de sessão nova, oculto até o professor selecionar Exibir no projetor. Trocar modo envia visible=false explicitamente. Top 5 individual é escolha explícita, sem opção de nomes identificáveis ou lista completa. OFF oculta placar sem interromper ledger de XP.
- Teach mostra equipes ativas, posição, identidade, XP, contagem de membros e elegibilidade; não mistura lista individual na projeção de equipes. Com zero equipes, orienta formação. Top 5 individual docente é privado, com nomes; os identificadores públicos são "Participante 1" a "Participante 5", sem iniciais. Identificadores são rótulos de posição, não IDs permanentes.
- Backend impõe ALL no coletivo (até 12 equipes), TOP_5/anônimo no individual. A equipe pública só aparece se tiver evento de pontuação e pelo menos dois membros; recalcula posições entre elegíveis, não inclui contagens, IDs, contribuições individuais ou nomes de alunos como campos. Sem equipe elegível, resposta pública fica oculta; se consentimento ainda ativo, professor vê aguardando XP. Empates mantêm posição compartilhada.
- Em leitura de configuração legada individual com nomes ou ALL, normaliza para Top 5 anônimo oculto sem regravar JSON. Configuração legada já anônima/Top 5 mantém a visibilidade conforme ADR. Flag OFF preserva payload e regra legados, incluindo iniciais e preferências de quantidade, e rollback de TEAMS continua fail-closed.
- Projetor usa somente publicTeams quando modo TEAMS, inclusive se payload misturado. Não exibe contagem individual nesse modo. Grade de duas colunas no desktop e uma no mobile, identidade reutilizada. Ranking não aparece offline, sem sessão ativa, OFF ou sem equipes elegíveis. Reconexão exige AUTH_OK + RUNTIME_SNAPSHOT. Ordenação local de eventos por generatedAt (incluindo fração de nanossegundos) recusa estados anteriores no mesmo escopo; snapshot de reconexão é autoritativo. Teach também reconcilia GET/WS/PUT.
- Identificadores genéricos e filtro de membros reduzem exposição direta, não garantem anonimato estatístico: pontuação, grupo pequeno ou nome de equipe escolhido pelo professor podem permitir inferência. Não usar nomes pessoais em equipes. Política de agregação mais forte requer decisão de produto. Timestamp não é versão monotônica distribuída e não substitui teste real de concorrência/entrega.

## Validação

- 745/745 unitários frontend (inclui ordenação de eventos submilissegundo) e TypeScript aprovados.
- 14 unitários backend direcionados e 16/16 IT PostgreSQL: 12 equipes elegíveis, zero equipes, opt-in, pseudônimos, flag OFF, snapshot/reversão, formação e concorrência. Não soma a suíte direcionada novamente à suíte completa.
- 4/4 Playwright Chromium/WebKit com API/WS simulados: Teach muda modos sem projetar automaticamente, opt-in explícito, OFF; projetor coletivo com 12 equipes, payload misturado sem render de linha individual, hide, evento atrasado e offline. Teste em 320–1440px do Teach e 390/1440 do projetor. Não comprova reconexão real, latência ou homologação física.
- CI da base 47421840727 reprovada antes de executar etapas verificáveis, E2E puladas; causa não estabelecida.

## Próximo passo

I5.4: Learn recebe somente a própria identidade de equipe e sua pontuação, usando credencial da sessão e autorização contextual. Não reutilizar resposta docente nem expor membros de outras equipes; tratar sem equipe/saída/reconexão e desligamento da flag. I5.5: fluxo real integrado, carga e entrega WS, regressões, acessibilidade e aceite físico. Curadoria e Lousa seguem piloto separado. Sem merge/main, ativação de flag, Figma ou deploy. NO-GO release.

Validação adicional: 363/363 unitários backend completos, build de produção frontend aprovado, lint escopado 0 erros/21 avisos em componentes existentes.
