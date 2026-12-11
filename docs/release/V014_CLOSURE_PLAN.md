# Plano de fechamento da v0.14 — sem ampliar escopo

Proposta de execução vinculada à candidata 2798e311, CI 48318458256. O gate operacional atual permanece NO-GO. Não usar o catálogo de proposta como atestado.

## Prioridade 1 — remover bloqueios técnicos com evidência

| Pacote | Trabalho | Saída |
|---|---|---|
| P1 | Consolidar evidência por ID: logs CI exatos (incluindo skips), auditoria de autorização, regressão de conteúdo e integridade acadêmica | Relatório verificável com resultado e limites por critério; sem PASS por nome de teste |
| P2 | Revalidar restore/rollback, manifesto pareado, espaço/alertas e backup recente; rotação do OAuth exposto, definir retenção e RPO/RTO, sem apagar backups antes de aprovação | Evidência de recuperação recente e decisões do responsável |
| P3 | Comparar flags efetivas do runtime e configuração candidata, revisar escopo docente único, V90 e provedores | Google existente testado com conta autorizada; Microsoft, vinculação e Teams não habilitados implicitamente; lista exata de flags validada |
| P4 | Ensaios isolados dirigidos a autorização contextual, offline, importação, revisões, XP, concorrência e mídia | Resultados no SHA candidato, usando fixtures sintéticas quando adequado, separados de teste de provedor real |

## Prioridade 2 — uma rodada física integrada

Em vez de múltiplas sessões redundantes, recolher evidência individual dos critérios no mesmo roteiro.

1. Safari em iPhone e Chrome/PWA em Android: entrada, login/convite, turmas, leitura, navegação, instalação/atualização e reconexão. Testar offline apenas quando capacidade autorizada e habilitada; comprovar bloqueio quando OFF. Anotar aparelho/SO/browser, SHA, flags, esperado/obtido.
2. Acessibilidade: VoiceOver real, foco e teclado, zoom/reflow, mapa/leitura, temas, controles da Arena e feedback de estado.
3. Docente e participantes em dispositivos distintos: iniciar, retomar, encerrar; timer e som, projeção com dois projetores, rede degradada/reconexão, privacidade e ausência de XP duplicado. Usar participantes e dados de teste.
4. Provedor autorizado em HTTPS real: login Google existente, identidade e escopo, aprovação/recusa de ingresso, revogação e navegador compartilhado. Não ligar outros provedores para obter PASS.
5. Registrar falha e reteste; evidência não coletada permanece pendente. Não alterar funcionalidades fora das correções necessárias.

## Prioridade 3 — governança e promoção

- Responsável aprova ou revisa ADR-0106; implementar avaliador em modo sombra, comparar com o atual, validar testes positivos/negativos, depois discutir adoção. Não enfraquecer gate para liberar v0.14. Nenhum atestado automático a partir desta auditoria.
- Após evidências prévias e autorização operacional, plano de manutenção e rollback com confirmação de V86, backup fresco, parada de escritas, reconciliação, invalidação V90 no rollback e smoke seguro.
- Verificar a implantação efetiva em produção: identidade SHA/backend/frontend/V92, HTTPS, sessão, flags, autorização e fluxo crítico. Se falhar, manter tráfego fechado ou reverter conforme plano.
- Tag/release somente após GO conforme a política vigente aprovada; registrar commit, imagens e operação. As etapas pós-deploy são propostas de separação de fases, não alteração automática do fluxo atual.

## Critério de conclusão deste planejamento

Auditoria cobre exatamente 66 IDs, com referências verificadas na árvore versionada e observações de logs disponíveis; classificação não equivale a PASS. Governança proposta separada da main da release; nenhuma implementação normativa, flag, dado, deploy ou tag modificados por esta etapa.
