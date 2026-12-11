# Proposta de transição do gate operacional por fases (não normativa)

> **Implementada** em 2026-12-11: ver [RELEASE_GOVERNANCE.md](RELEASE_GOVERNANCE.md). Este documento permanece como registro da proposta.

Estado: revisão proposta. O avaliador sombra não autoriza operações, a CI do
PR precisa passar e o gate final vigente continua fail-closed. Não executar
deploy a partir deste documento.

## Correção da circularidade

O gate de identidade implantada requer o SHA e schema do runtime real. Não
preencher PASS com preview ou com a identidade pré-deploy dos artefatos.
Separar a autorização de uma janela restrita da autorização para reabrir
tráfego e publicar. A identidade de produção pertence à fase VERIFY.

| Fase | Entrada e requisito | Saída |
|---|---|---|
| PREPARE | CI e artefatos do SHA exato; 66 IDs preservados; todos os critérios pré-deploy comprovados ou decisões de aplicabilidade aprovadas; plano/flags, janela e autorização explícita | Atestado de preparação, vinculado ao SHA, ambiente, digests e política aprovada |
| DEPLOY | Atestado válido, tráfego/escritas suspensos, backup V86 fresco e verificado na estação autorizada, plano de rollback e sem sessões ativas | Implantação restrita, sem liberar tráfego |
| VERIFY | Schema V92 e identidade real de frontend/backend, integridade acadêmica, smoke HTTPS e OIDC, flags efetivas, observabilidade | Evidência pós-deploy; se falhar, manter manutenção e reverter conforme plano |
| PUBLISH | Todos os 66 critérios avaliados, aceite operacional final do responsável, CI e identidade do runtime; nenhuma pendência bloqueante | Reabertura controlada, verificações externas e tag/release estável no SHA implantado |

A eventual implementação deverá distinguir os estados GO_PREPARE e
GO_PUBLISH, sem aceitar o primeiro como o segundo. Validação independente da
CI exata, backup fresco e prova de identidade no runtime são invariantes.
Critérios que dependem da configuração efetiva só podem ser fechados após
verificação correspondente. Uma lista explícita e revisada de critérios por
fase é necessária; nenhuma inferência genérica pelo nome do critério.

A rota V86→V92 é a proposta operacional, não uma aprovação automática de
V68–V75. Até adoção normativa, esses quatro IDs ainda exigem evidência pelo
gate vigente. A eventual não aplicabilidade requer decisão comprovada e
revisada, não um PASS fabricado.

## Proteção do material de recuperação

O gate atual usa verify-backup.sh e verify-media-backup.sh com dump e TAR
em claro; não passar arquivos .age diretamente. A transição deve usar o
verificador canônico do ponto cifrado, em estação de recuperação autorizada,
com dados em volume protegido e chave privada nunca transferida à VPS.
Não registrar credenciais ou dados acadêmicos em artefatos públicos.

## Aceite da futura implementação normativa

- Recusar PREPARE sem evidência, autorização, CI exata ou backup.
- Recusar VERIFY/PUBLISH sem implantação comprovada ou com digest divergente.
- Recusar alteração da política ou SHA entre as fases.
- Recusar perda de evidências, flags divergentes, FAIL e skips injustificados.
- Nunca abrir tráfego ou criar tag em caso de falha ou de GO ausente.
- Testar o ciclo completo isolado, comparar com gate atual, revisar
  independentemente e obter aprovação explícita antes de merge.

A mudança aqui é de especificação; nenhuma permissão de deploy foi criada.
