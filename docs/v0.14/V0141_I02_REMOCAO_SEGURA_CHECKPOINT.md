# V0141 I02 — remoção segura de forma de acesso (baseline 023dbf81)

Flag OFF (rotas só existem com `oidc.enabled` + `account-link.enabled`). Maven NÃO executado: nada compilado/testado ainda.

## Implementado
- `StudentOidcLinkAdapter`: `Operation {LINK, REMOVE}` no mesmo intent dual-proof (REAUTH atual → TARGET = identidade a remover autenticada no provedor → CONFIRM por UUID do intent). Nenhum ID externo trafega ao browser; status mostra provedor + nome + `operation`.
- TARGET em REMOVE exige identidade OIDC **ativa, da MESMA conta** e diferente da atual (`isRemovableIdentityOf`); `auth_time` não foi afrouxado.
- `StudentAccountService.removeVerifiedOidcIdentity`: lock `students FOR UPDATE` → `student_accounts`/identidades da conta `ORDER BY id FOR UPDATE`; revalida atual (ativa, utilizável) e alvo (ativa, mesma conta, distinta); recusa se restaria < 1 identidade ativa; só `revoked_at = now()` (linha preservada → impede reprovisionar/relink). Nada é transferido/apagado.
- Sem deadlock: link = advisory → student SHARE; anonimização/submissão = student primeiro; remoção não toma advisory. Remoções cruzadas A↔B serializam no lock do student; perdedora relê a própria identidade revogada e é recusada.
- Token exchange com RestClient (connect 3s / read 5s), sem JWT caseiro.
- Controller: `StartRequest.operation` (ausente = LINK), `StatusView.operation`.

## Política de claims/sessões
- Sessões HTTP: autorização reconsulta `revoked_at` por request → sessão da identidade removida morre na próxima requisição.
- Tokens de participante ao vivo: ligados a `session_participants.access_identity_id`, validados contra `revoked_at` (SessionJoinService) → param de valer.
- Device claims não são presos à identidade (já revogados no claim da conta) e tokens docentes não são tocados: nenhuma revogação adicional.

## Limitações / não demonstrado
- Identidade institucional desativada não consegue provar a remoção → recuperação supervisionada continua necessária; sem bypass.
- `canRemove` em capability e UI: NÃO feitos (orquestrador).
- NÃO adicionados: testes de Clock/TTL, callback concorrente, logout em voo, aud/exp/assinatura inválidos, e IT HTTP do fluxo REMOVE; persistência de tokens não demonstrada. Existentes de LINK em `StudentAccountLinkHttpIT` devem ser reexecutados.
- Pré-requisito do timeout: `RestClient.Builder#messageConverters` (Spring 7, possivelmente deprecated) — conferir compilação.

## Testes novos (`StudentAccountFoundationIT`)
- `removeRevokesOnlyOtherActiveIdentityKeepsRowAndBlocksReprovisionAndLastRemoval`
- `crossRemovalAremovesBAndBremovesAHasExactlyOneWinner`

## Checkpoint consolidado — encerramento funcional local

Esta seção prevalece sobre o relato inicial acima. Claude Code concluiu a sessão de edição (exit 0, 112005 ms, US$0,4426966 equivalente, não cobrança adicional confirmada). O orquestrador revisou, corrigiu o import do conversor OAuth após falha de compilação, exigiu explicitamente mesma conta e estado utilizável nos locks de remoção, tornou a operação do intent imutável, integrou capability e interface, completou testes e validou localmente. Nenhuma alteração de dependência ou migration. A afirmação anterior de ausência de deadlock é justificativa da ordem de locks, não garantia geral; remoção cruzada foi comprovada por teste concorrente.

I01/I02: implementação funcional local encerrada. Intent LINK/REMOVE separado do login, dupla prova fresca, confirmação exata, operação imutável, tempo limite de token exchange (connect 3s/read 5s; não é deadline de toda a operação ou do JWKS), expiração absoluta, rejeição de replay e logout em voo. Revogação da identidade adicional mantém linha e credencial em uso, sem reprovisionamento, relink, fusão ou transferência de registros. UI distingue confirmação de remoção e vinculação, oferece apenas provedores ativos não atuais quando canRemove permitido. Não há procedimento automático para recuperar conta institucional desativada; exige decisão supervisionada. Revogação local bloqueia próxima autorização HTTP da credencial removida; verificação de autorização do participante ao vivo existente foi inspecionada, não ensaiada de ponta a ponta nesta rodada. Não confundir revogação Ramuvi com logout/revogação no provedor, nem afirmar encerramento imediato de todos os sockets.

Validação dirigida:
- /tmp/ramuvi-v0141-revoke-java2.log: 6 unitários + 34 IT = 40 PASS, sem falhas/skips. Inclui FoundationIT 15, LinkHttpIT 12, AccessMethods 1, LinkFlagOff 1, MicrosoftRoutes 1, OidcRoutes 4. Remoção HTTP, sessão anterior 401, conta original preservada, recusa de outra conta/origem, remoção concorrente cruzada.
- /tmp/ramuvi-v0141-revoke-negative.log: 6 unitários repetidos + 14 LinkHttpIT, incluindo 2 novos casos (aud/exp/assinatura inválidos em ambas as provas, callback concorrente e logout durante exchange). Zero falhas/skips. Fixture sintética estendida, nenhuma mudança de código de produção após primeira rodada verde.
- /tmp/ramuvi-v0141-revoke-lifecycle.log: 2 novos unitários determinísticos, TTL exato, reinicialização do adapter e rotação de ID de sessão; não é reinício real do processo nem navegador real.
- Total distinto: 44 Java (8 unitários + 36 IT) em rodadas complementares, sem somar repetições.
- /tmp/ramuvi-v0141-revoke-{lint,type,build,browser}.log: lint, TS, build, 24/24 Playwright (12 Chromium + 12 WebKit mobile, 17,7s, 1 worker, 0 retry, APIs mockadas). Confirmação REMOVE explícita, capability, não oferece credencial atual isolada, cancelamento, escopo de conta. Compose config OK, porta 3326 livre e processos próprios terminados.
- Não é gate global v0.14.0 nem teste de provedor real. Sem GitHub Actions, push, deploy, Figma ou dados reais.

## Reconciliação da matriz I01 (21 requisitos)

Classificação de evidência, não aceite formal. Referências: StudentAccountLinkHttpIT (H), StudentAccountFoundationIT (F), StudentOidcLinkLifecycleTest (L), StudentAccountLinkFlagOffHttpIT (OFF). P significa evidência parcial, não teste reprovado. V significa cenário especificado exercitado no escopo sintético.

| IDs | Status | Evidência ou limite |
|---|---|---|
| 1 | V | H fullDualProofFlow + F linkedPersonalIdentity, preservação de vínculo/matrícula no domínio; não IdP real |
| 2–6 | V | H freshAuthTime / wrongOriginTarget |
| 7 | P | H invalidState e intentIsBound; não todos os casos de state ausente/de outra sessão |
| 8–10 | V | H wrongSignedNonceAndIssuer, refusesInvalidAudienceExpiryAndSignature, invalidState |
| 11–12 | V | L absoluteTtl, H invalidState e concurrentCallback |
| 13 | P | L restartAndSessionIdRotation; H logout em voo, sessão independente; não todas as trocas reais de conta no mesmo navegador |
| 14 | P | H conta desativada; F anonimização/revogação no domínio; não cada fase de callback |
| 15–18 | V | H wrongOriginTarget, csrfRoleProviderAndAnonymousChecks, OFF |
| 19 | P | H provedor inválido; não matriz de registros ausentes |
| 20 | P | H ausência de contas órfãs, inspeção do adapter sem save de authorized client; não prova de armazenamento completo |
| 21 | P | H status sem IDs externos, revisão do adapter; query code/state faz parte do protocolo; logs de proxy/ambiente real e canário não validados |

Conclusão: desenvolvimento funcional do I01/I02 encerrado nesta revisão; I03/I04 preservados; I05 verificação dirigida concluída, aceite de ativação pendente. Manter APP_STUDENT_ACCOUNT_LINK_ENABLED=false. Não afirmar 21/21 verdes nem liberar flag. Antes de ativar: revisão independente focal dos riscos residuais (inclui itens P), confirmar ausência de tokens/provas em armazenamento indevido e logs de callback, testar IdPs reais com auth_time válido em ambas as provas, registro Entra/callbacks autorizados, consentimento/retencao e piloto. A recuperação supervisionada sem posse das duas identidades não foi automatizada. Escopo single-instance. Sem novos incrementos funcionais ou refatorações por hipótese. Homologação f182d2b0 e release v0.14.0 preservadas; aprovação/implantação de nova candidata é ação separada.
