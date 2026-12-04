# I5.4 — Própria equipe no Learn

04/12/2026. Base 50e2a1ae, PR #212. D8, D17 e ADR-0099 rev. 2. Flag APP_SESSION_TEAMS_ENABLED continua OFF por padrão. Sem novas dependências, tabelas, rotas HTTP ou migrações.

## Contrato

- O runtime compartilhado por Learn (membro OIDC) e /join (credencial de participante) recebe o campo aditivo opcional ownTeam no snapshot privado. Ausente com a flag desligada; quando habilitada e sem equipe, o objeto tem team nulo. O snapshot público não recebe esse campo.
- A consulta nativa findOwnTeam usa sessão + participante resolvido pelo servidor, com equipe ativa, sessão ativa e soma dos eventos do ledger vinculados à equipe. Uma única instrução SQL evita combinar filiação antiga com pontuação de uma filiação posterior. Usa os índices V91/V92; não lê outras equipes para formar o DTO. O DTO contém apenas sessionId e team {name,colorKey,shapeKey,score}. Não inclui equipeId, participanteId, lista de membros, posição ou outras equipes. Não reatribui XP antigo e inclui reversões na equipe original.
- Mudanças de formação, identidade, lançamentos e reversões passam por publishScoreChange e disparam SESSION_TEAM_CHANGED (payload vazio), apenas para participantes registrados, após commit. Cada conexão autenticada pode solicitar OWN_TEAM_REQUEST; o servidor revalida a credencial vigente, ignora IDs fornecidos pelo cliente e responde OWN_TEAM_STATE somente ao socket solicitante. Não se usa o contrato do professor nem o placar público. A apresentação OFF controla a exposição pública; não desativa o acompanhamento privado da própria equipe.
- O cartão compacto reutiliza TeamMark e tokens semânticos, sem destino de navegação adicional. Só aparece na Dinâmica, autenticado e com snapshot atual da própria sessão, conexão online e equipe atribuída. Sem equipe, flag desligada, desconexão, revogação, encerramento ou mudança de acesso: oculto. Nenhum dado de equipe é gravado em armazenamento do navegador. Atualizações usam uma janela de coalescência de 500 ms, no máximo uma solicitação pendente; nova invalidação durante a consulta provoca nova leitura. Timeout de resposta (6 s) reconecta via fluxo existente. Durante atualização, o cartão é retirado até o dado autorizado chegar.
- Correção associada: o segundo socket do mesmo participante acessava o nome do estudante em uma entidade JPA destacada, causando LazyInitializationException. A projeção de conexão é agora construída dentro de transação de leitura com credencial revalidada. O teste de rede real revelou o defeito. AUTH_PARTICIPANT em canal de projetor ou socket docente é recusado para evitar registro híbrido e cruzamento de audiências, inclusive com Teams desligado. Para simular aluno com professor já logado, usar perfil/contexto de navegador separado.

## Segurança e limites

O sinal de invalidação não é um dado privado de equipe, embora revele que ocorreu uma atualização na sessão. A autorização do gateway continua válida para cada envio privado. Não é anonimato estatístico: a própria equipe pode ter somente um membro ou XP de ex-membros; seu total pode permitir inferências. A política do projetor de dois membros permanece independente. NÃO modificar o ledger ou inventar uma política de XP sem aprovação. A leitura autorizada não elimina uma corrida de mudança de vínculo logo após a consulta: invalidações e reconsulta convergem para o estado atual; a homologação de concorrência sob carga deve medir esse intervalo.

O broadcast vazio por alteração seguido de consultas individuais tem custo O(participantes) por janela; bursts são agrupados no cliente, mas ainda requerem medição de volume de frames, carga de consultas, latência e UX (possível oscilação do cartão) com turma real. Sem aprovação de carga, não promover a flag. Não há homologação física nem Figma neste incremento. Testes do navegador usam API/WS simulados, não provam OIDC de provedor real.

## Gates

- Verificação de autorização, isolamento entre duas equipes, reatribuição e reversão em PostgreSQL; testes reais de WebSocket com dois participantes, atualização após commit, solicitação com IDs forjados, segunda conexão e revogação; testes unitários de contrato e controle de audiência. O primeiro teste real encontrou a falha de JPA, corrigida; a suíte completa exigiu registro explícito do novo evento exclusivamente STUDENT no teste de audiência.
- Playwright: 4/4 (Chromium/WebKit) no Learn membro e /join legado. 320/390/768/1440 px, troca de aba, coalescência de cinco sinais em uma requisição, remoção, desconexão e recuperação via snapshot, finalização, ausência do cartão com flag desligada. Frontend 745/745 testes unitários, TypeScript e build de produção aprovados; lint escopado 0 erros e 8 avisos.
- CI da base 47423064959 reprovada em ~2 s, E2E pulado, causa não comprovada.

Próxima etapa I5.5: validar fluxo integrado professor/aluno/projetor com flag ON/OFF, carga/entrega concorrente, reconexão e revogação, migração com dados V91→V92, privacidade, acessibilidade, regressões e homologação. Corrigir/verificar CI antes de promover ambiente compartilhado. Lousa permanece piloto isolado. Sem merge, deploy, alteração na VPS ou ativação de flags. NO-GO release.

Resultado final: 365/365 unitários backend, 24/24 IT (inclui WebSocket real), 745/745 unitários frontend e 4/4 Playwright. Total 1138 testes, sem contagem duplicada.
