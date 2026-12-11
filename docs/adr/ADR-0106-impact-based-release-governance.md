# ADR-0106 — Governança de releases por impacto e evidências

**Estado:** aceito — implementação normativa em 2026-12-11 por instrução explícita do responsável (o gate legado permanece em vigor; ver "Transição").
**Data:** proposto em 2026-12-09; aceito em 2026-12-11.
**Referências:** ADR-0040, ADR-0079, ADR-0096, ADR-0103, ADR-0053, ADR-0104 e ADR-0105.

## Contexto

O gate v0.14 acumula 66 critérios herdados. A CI exata, a recuperação externa e a migração/rollback isolados da candidata estão verificadas, mas a mera presença de uma RC histórica, um arquivo de teste ou um PASS anterior não prova o aceite integral do critério. A auditoria identificou redundância de coleta, ausência de metadados de reuso e mistura entre pré-condições de implantação e observações que só são possíveis após a implantação. Isso não constitui autorização para remover controles ou promover a candidata atual.

A diferença entre o runtime V86 e a candidata V92 inclui mudanças transversais em identidade, autorização, dados e experiência. Logo, muitos controles condicionais continuam aplicáveis nesta release.

## Decisão proposta

Preservar os 66 identificadores e suas condições materiais, organizados em 12 famílias. O catálogo e a matriz de auditoria são não normativos até aprovação da política e de uma implementação revisada. Cada família conserva critérios individualmente rastreáveis, inclusive quando um único ensaio satisfaz mais de um critério.

1. **A — recorrente:** evidência atual da release ou implantação. CI, identidade dos artefatos, segurança/privacidade, recuperação, política de flags, decisão do responsável e validação de runtime nunca são dispensados.
2. **I — impacto/exposição:** revalidar se o componente, contrato, dependência transitiva, política, dado, configuração, navegador, perfil ou ambiente relevante mudou; exposição de uma capacidade antes desabilitada também dispara revalidação. Mudança incerta implica aplicabilidade.
3. **H — rota histórica:** preservar contratos/migrations e resultados anteriores; ensaiar rotas efetivamente suportadas. Uma origem fora da matriz de suporte exige decisão explícita, caminho intermediário quando aplicável e comunicação. Nenhum histórico é presumido aprovado.

A política não substitui um teste por outro de natureza diferente. Teste sintético, revisão, declaração do operador, piloto físico, evidência de runtime e teste de recuperação são tipos distintos.

## Controles e fases

| Controle | Família | Fase mínima |
|---|---|---|
| G01 | CI, artefatos, revisão e segurança de dependências | pré |
| G02 | Identidade do build, roteamento, TLS e sessão | pré + pós |
| G03 | Backup, recuperação externa, capacidade e continuidade | pré + janela + operação |
| G04 | Linhagem, migração e rollback | pré + janela |
| G05 | Identidade, autorização, credenciais e ingresso | pré + smoke pós |
| G06 | Segurança/privacidade, escopo docente e flags | pré + pós |
| G07 | Experiência física e acessibilidade | pré |
| G08 | Arena, sessão, rede e piloto pedagógico | pré + smoke pós |
| G09 | Offline, PWA, isolamento e atualização | pré |
| G10 | Segurança de conteúdo/importação e integrações | pré |
| G11 | Integridade acadêmica, revisão, publicação, equipes/XP | pré + smoke pós |
| G12 | Decisão operacional e promoção | pré + pós |

As fases propostas são:

- **PREPARE:** nenhuma mudança em produção; candidata e baseline fixadas por SHA, inventário de impacto e configuração pretendida, CI integral no SHA, artefatos e checksums, evidência por critério, política de acesso/flags e plano de recuperação. Gates físicos aplicáveis concluídos. O responsável aprova o escopo e a janela; o verificador técnico não autoriza por si só.
- **DEPLOY:** manutenção, confirmação de ausência de sessões/escritas, ponto de recuperação consistente e fresco, migração, smoke em acesso restrito. Nenhuma abertura de tráfego enquanto integridade ou identidade estiverem inconclusivas.
- **VERIFY:** comprovar SHA/backend/frontend/schema, roteamento TLS, sessão e fluxos críticos na implantação real. Verificar flags efetivas e saúde. Falha implica interromper a promoção e aplicar procedimento de rollback apropriado ao schema/credenciais; não reiniciar binário V86 sobre banco V92.
- **PUBLISH:** somente com decisão GO operacional e evidências pós-deploy, tag anotada no SHA efetivamente implantado e release estável. Registrar baseline e observabilidade. Operação posterior mantém backup, monitoramento e revisão de incidentes; publicação não substitui manutenção.

Separar critérios pré/pós resolve a circularidade de exigir prova do runtime futuro antes do deploy. Enquanto a transição não for aprovada e implementada, manter o gate vigente e sua semântica fail-closed.

## Reuso de evidências

O registro privado deve conter, no mínimo: ID do critério, tipo de evidência, fonte resolvível e checksum/identificador imutável, SHA testado, digest de artefato se pertinente, data, verificador, resultado, escopo/contrato e dependências, ambiente e flags (sem segredos), versões de SO/browser/serviços quando pertinentes, validade e limitações.

O registro da candidata mantém a referência original e uma decisão de aplicabilidade. Para reuso exige PASS anterior comprovado, origem verificável, escopo e versões compatíveis, comparação de mudanças entre o SHA original e o candidato (incluindo migrations, lockfiles, configuração e dependências transitivas), ausência de incidente/CVE/alteração de premissa que invalide o resultado, e revisão explícita. Em caso de dúvida, expiração, fonte inacessível, teste pulado, evidência parcial ou classificação incompleta, revalidar. Não reescrever timestamp ou SHA de evidência antiga como se fosse execução atual.

Estados propostos: PENDING, PASS_CURRENT, PASS_REUSED, NOT_APPLICABLE_JUSTIFIED, FAIL e BLOCKED. Reuso e não aplicabilidade são decisões distintas: N/A exige justificativa objetiva, referência ao escopo/matriz de suporte/flag, verificação de não exposição e aprovação do revisor; não existe N/A genérico. Critérios recorrentes não admitem N/A. Evidências privadas, tokens, dados acadêmicos e chaves não são publicados no Git/Notion.

## Guardrails e aceitação da implementação futura

- CI exata, metadata, licença, lineage, hashes Flyway, artefatos, integridade, autorização, privacidade, recuperação real, ausência de falhas críticas e decisão humana são invariantes. Não usar exceção para vulnerabilidade bloqueante, perda de dados, vazamento ou autorização insegura.
- Manter validação de todo critério, sem downgrade de rigor, sem eliminar testes ou tratar skip como PASS. A classificação não decide automaticamente o impacto por glob isolado; usar mapa de dependências e revisão humana conservadora.
- Validar 66 IDs exatos, sem omissões, duplicatas, gates desconhecidos ou campos livres que aceitem aprovação vazia. Novos IDs entram inicialmente PENDING. Uma família nova não substitui os filhos.
- Vincular decisão e manifesto à versão, ambiente, SHA, baseline e CI. Verificar evidência de origem; rejeitar SHA/artefato divergente, evidência indisponível, expirada, alterada ou de outro escopo. Datas e resultados devem ser válidos, não apenas strings preenchidas.
- Testes negativos obrigatórios: catálogo alterado/ausente, dependência transitiva alterada, configuração/flag alterada, reuso sem PASS ou checksum, dados incompletos, novo gate não classificado, falsa justificativa N/A, falta de prova física, tentativa de publicar antes do pós-deploy e tentativa de ultrapassar NO-GO. Incluir testes positivos de agrupamento, reuso e N/A estritamente justificados.
- Implementar primeiro um relatório em modo sombra, sem poder publicar ou substituir o validador. Comparar resultados com o gate atual e revisar discrepâncias. Só após aceite formal integrar o novo avaliador ao pipeline e executar CI completa. Alterar governança não muda silenciosamente a candidata congelada: registrar versão/commit da política, revisar como se vincula ao SHA testado e executar os checks necessários. Sem merge automático.

## Alternativas e consequências

- Reexecutar indiscriminadamente todos os roteiros históricos: simples de entender, porém repetitivo, mistura fases e favorece preenchimento mecânico sem prova.
- Reduzir a lista por versão ou aceitar genericamente RCs/CI: rejeitado por perder rastreabilidade e criar falsos GO.
- Catálogo versionado, escopo de impacto e reuso auditável: opção proposta. Aumenta custo inicial de registro e revisão, mas reduz duplicação comprovável em releases futuras. Não promete redução nesta release de alto impacto.

## Transição da v0.14

Manter candidata 2798e311 e produção V86 preservadas. Recuperar evidências históricas, executar revalidações de alto risco da matriz, resolver política/flags, rotação OAuth e retenção, obter validação física e operacional, preparar janela e validar pós-deploy. O aceite funcional registrado não é GO operacional. Nenhuma alteração do gate atual, tag estável ou deploy é autorizada por este ADR proposto.

Ver [auditoria dos 66 critérios](../release/V014_GATE_AUDIT_20261209.md) e [catálogo não normativo](../release/GATE_CATALOG_PROPOSAL.json).

Avaliador em modo sombra (não normativo, fora do `release-gate.sh`): [SHADOW_GATE.md](../release/SHADOW_GATE.md). Proposta de rota operacional da v0.14 (V86 → V92), sem PASS para rotas históricas e sem efeito no gate vigente: [V014_ROUTE_PROPOSAL_V86_V92.md](../release/V014_ROUTE_PROPOSAL_V86_V92.md).

## Implementação normativa (2026-12-11)

A política deixa de ser apenas proposta. A implementação é
[`scripts/release/release-governance.py`](../../scripts/release/release-governance.py), com
[catálogo normativo](../release/GATE_CATALOG.json), [mapa de impacto](../release/IMPACT_MAP.json) e o
procedimento em [RELEASE_GOVERNANCE.md](../release/RELEASE_GOVERNANCE.md). O catálogo preserva os 66 IDs,
as 12 famílias e a distribuição A21/I41/H4 do catálogo proposto e acrescenta, por critério, as fases,
os tipos de evidência exigidos por fase e os domínios de impacto.

Decisões desta implementação:

- Estados por critério: PASS, FAIL, PARTIAL, PENDING, BLOCKED e NOT_APPLICABLE. Reuso é metadado
  (`origin: CURRENT | REUSED`), não estado; os estados PASS_CURRENT/PASS_REUSED da proposta viram
  PASS + origem.
- A: evidência no SHA exato, sem reuso e sem N/A. I: reuso só com PASS original, arquivo íntegro,
  SHA ancestral, revisor do reuso, validade, flags iguais às pretendidas e **ausência de impacto
  determinada pelo mapa** entre o SHA da evidência e a candidata. Caminho sem regra é UNKNOWN e,
  como dependências, infraestrutura, segurança, flags e build, invalida o reuso de qualquer critério I.
  H: decisão de rota SUPPORTED (exige ensaio no SHA) ou UNSUPPORTED (N/A com fundamentação, responsável,
  revisor distinto, data e arquivo íntegro). Nenhum PASS é usado para não aplicabilidade.
- Um tipo de evidência não substitui outro: CI não cumpre PHYSICAL, fixture não cumpre PROVIDER e
  preview/pré-deploy não cumpre RUNTIME.
- Fases encadeadas por registros selados (`recordSha256`) e vinculados a SHA, política (digest de
  catálogo, mapa e avaliadores), ambiente, flags e digests de artefatos. GO_PREPARE autoriza apenas a
  janela; GO_DEPLOY autoriza implantação restrita sem tráfego; GO_VERIFY autoriza a liberação controlada;
  só GO_PUBLISH autoriza tag/release, no SHA observado em execução. A ferramenta nunca executa nenhuma
  dessas ações.

## Transição

O gate legado (`v011-readiness.py` e `release-gate.sh final`) **não foi alterado nem substituído**.
GO_PUBLISH exige, além das regras novas, compatibilidade com ele: um critério resolvido como
NOT_APPLICABLE (que o gate legado não expressa) só é aceito com decisão registrada de substituição do
requisito legado para aqueles IDs, nomeada, revisada por outra pessoa, datada, vinculada à candidata e
ao digest da política. A substituição completa do gate legado exige revisão independente
que confirme garantias equivalentes ou superiores. Limites: o selo dos registros detecta edição, mas
não é assinatura; o hash de evidência prova integridade, não veracidade nem identidade do revisor.
