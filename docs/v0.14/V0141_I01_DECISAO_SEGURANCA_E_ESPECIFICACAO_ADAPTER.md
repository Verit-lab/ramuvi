# v0.14.1 — I01: decisão de segurança e especificação do adapter de dupla prova

06/12/2026 | Status: **I01 NÃO concluído**. Nenhum callback mutante, rota de vínculo ou flag foi criado. Vínculo permanece fundação interna (`StudentAccountService.linkVerifiedOidcIdentity`), sem rota HTTP.

## 1. Decisão de segurança

1. **`prompt` não é prova de reautenticação.** `prompt=login` (Microsoft, documentado em
   https://learn.microsoft.com/pt-br/entra/identity-platform/v2-protocols-oidc) é um *pedido* ao provedor. O backend só pode confiar em um **claim assinado** do ID token validado.
2. **Prova fresca = `auth_time` assinado e recente.** Regra: exigir `auth_time` presente, numérico, `now - auth_time <= janela` (sugestão 300 s, coerente com o TTL do intent) e `auth_time <= now + skew` (skew ≤ 60 s). **Ausente, não numérico, antigo ou futuro ⇒ recusar** (fail closed). Nenhum fallback para `iat`.
3. **Google:** o Security Bundle (https://developers.google.com/identity/siwg/security-bundle) documenta que **não suporta pedido de reautenticação**; `auth_time` é referenciado em https://developers.google.com/identity/openid-connect/reference e depende de claims/configuração. Sem teste real comprovando `auth_time` fresco em um fluxo forçado, **Google não pode ser origem da prova fresca** (pode, em tese, ser a *segunda* identidade, que só exige callback validado). Isso é uma restrição a confirmar, não suposição de suporte.
4. **Microsoft:** `prompt=login` + `max_age=0` solicitados, mas só vale se `auth_time` (claim opcional no Entra; exige configuração) vier no token. Se o tenant não emitir, o fluxo fica indisponível, não relaxado.
5. **Habilitação:** flag específica permanece OFF até haver teste real por provedor (registro Entra, callback HTTPS real, TI) — itens externos já listados em I05. Sem eles, não habilitar.
6. Não há validação JWT caseira: assinatura, `iss`, `aud`, `exp`, `nonce`, `state`, PKCE ficam com o Spring Security.

## 2. Especificação do adapter dedicado (próxima fatia)

Objetivo: obter uma `OidcUser` validada **sem** alterar o `SecurityContext` da sessão, **sem** provisionar conta e **sem** guardar authorized client/token.

### 2.1 Componentes
- `LinkProofAuthorizationRequestRepository` (implementa `AuthorizationRequestRepository<OAuth2AuthorizationRequest>`), **separado** do repositório do login. Guarda a request em atributo de sessão com nome próprio, uma por fase/intent, com TTL absoluto.
- `OAuth2AuthorizationRequestResolver` próprio (`DefaultOAuth2AuthorizationRequestResolver` + customizer): PKCE S256 (Spring já gera `code_challenge`), `state`/`nonce` do Spring, `redirect_uri` **exclusivo** `/api/student-oidc/link/callback/{registrationId}` (distinto do login), `max_age=0` e `prompt=login` apenas para a fase de reautenticação. `registrationId` ∈ {google, microsoft} e configurado.
- Callback (próxima fatia) usa **`OidcAuthorizationCodeAuthenticationProvider`** instanciado manualmente com `OidcIdTokenValidator`/`JwtDecoderFactory` padrão do Spring e o `OAuth2AccessTokenResponseClient` padrão: chamar `authenticate(new OAuth2LoginAuthenticationToken(registration, exchange))` e ler `OidcUser`/`getIdToken()`. **Não** chamar `SecurityContextHolder.setContext`, **não** usar `OAuth2LoginAuthenticationFilter`, **não** salvar em `OAuth2AuthorizedClientService`, descartar access/refresh token imediatamente.
- Após o provider, a verificação de `auth_time` (item 1.2) e a comparação com o intent: fase REAUTH exige `iss`+`sub` iguais à identidade original da sessão; fase TARGET exige identidade **diferente** da original.

### 2.2 Intent (estado)
Tabela/armazenamento a decidir (migration só com justificativa prévia; alternativa: atributo de sessão assinado pelo servidor com consumo atômico). Campos: `intentId` aleatório 256 bits, `accountId`, hash de `iss|sub` original, id da sessão (hash), `phase` (REAUTH → TARGET → CONFIRM), `state` do Spring, `expiresAt` (5 min absoluto), `consumedAt`. Um intent ativo por sessão. Consumo por `UPDATE ... WHERE consumed_at IS NULL AND expires_at > now() AND phase = ?` (atômico; 0 linhas ⇒ falha genérica). O callback **não** escolhe alvo: o alvo vem da request guardada sob o `state` do Spring.

### 2.3 Confirmação
`POST` com CSRF após ambas as provas; exibe provedor + nome de exibição seguro (sem inventar e-mail verificado). Consumir intent **antes** da mutação; revalidar identidade original e alvo; chamar `linkVerifiedOidcIdentity` em transação. Sem IDs externos em URL/log/localStorage; mensagens de colisão genéricas.

## 3. Matriz de testes (IdP sintético assinado, sem mockar criptografia)

| # | Caso | Esperado |
|---|------|----------|
| 1 | Fluxo completo: reauth Microsoft com `auth_time` fresco → alvo Google → confirmar | Vínculo criado; mesmo accountId/studentId/enrollmentId; SecurityContext intacto |
| 2 | `auth_time` ausente | Recusa; nada persistido |
| 3 | `auth_time` antigo (> janela) / futuro (> skew) | Recusa |
| 4 | Só `prompt=login` sem `auth_time` | Recusa |
| 5 | Origem reautentica com `sub` diferente do original | Recusa |
| 6 | Alvo = identidade original | Recusa |
| 7 | `state` inválido / ausente / de outra sessão | Recusa, intent não consumido indevidamente |
| 8 | `nonce`, `iss`, `aud`, assinatura, `exp` inválidos | Recusa (Spring) |
| 9 | PKCE verifier errado | Recusa |
| 10 | Callback repetido (replay) | Segunda chamada sem efeito |
| 11 | Intent expirado (TTL) / cancelado | Sem efeito; sem conta órfã |
| 12 | Callback concorrente do mesmo intent | Exatamente um consumo |
| 13 | Sessão rotacionada / logout / troca de conta entre fases | Recusa |
| 14 | Conta mudou (revogada/inativa/aluno anonimizado) entre fases | Recusa |
| 15 | Alvo já existe em outra conta / revogado | Recusa genérica, sem fusão |
| 16 | CSRF ausente no início/confirmação | 403 |
| 17 | Flag OFF | 404, nenhuma rota/registro ativo |
| 18 | TEACHER / guest / anônimo | 403/401 |
| 19 | `registrationId` não permitido/não configurado | Recusa |
| 20 | Nenhum `OAuth2AuthorizedClient`/token persistido; nenhuma conta provisionada | Verificado em DB |
| 21 | Logs e URL sem `iss`/`sub`/token | Verificado |

## 4. Impedimentos atuais
- Sem prova de `auth_time` fresco por provedor (Google sem suporte documentado a reautenticação).
- Armazenamento do intent ainda não decidido (sessão vs. tabela nova; migration exige justificativa).
- Registro Entra e callback HTTPS reais pendentes (externos).

A próxima fatia deve implementar o adapter conforme §2 **apenas** com a matriz §3 verde e a flag OFF.

### Implementação (fatia I01/I02, NÃO verificada por execução até o orquestrador rodar os ITs)

- `StudentOidcLinkAdapter` + `StudentOidcLinkController` (`/api/student-account/link/{start,callback/{id},status,confirm,cancel}`), só com `app.student-identity.oidc.enabled` **e** `app.student-identity.account-link.enabled` (default OFF; sem flag = sem bean/rota).
- Intent **em memória, por sessão HTTP** (chave = SHA-256 do id da sessão), objeto estável em `ConcurrentHashMap`, transições sob `synchronized(intent)`, remoção condicional, TTL absoluto 5 min, 1 intent/sessão. **Restrição: instância única** (sem distribuição; reinício invalida, fail-closed). Multi-instância exige sticky session ou store compartilhado antes de habilitar.
- `auth_time` assinado exigido nas **duas** provas (janela 5 min, skew 60 s, sem fallback `iat`). Redirect URI a registrar nos IdPs: `<public-base-url>/api/student-account/link/callback/{google|microsoft}`.
- Remoção de forma de acesso: **adiada** (`canRemove=false`, sem rota nem botão). UI de vínculo: pendente até ITs verdes.
- Lacuna: Google/Entra reais não comprovados emitindo `auth_time` (flag permanece OFF).

### Emenda de segurança do orquestrador

O item que admite Google como alvo somente por callback validado não é autorização para relaxar prova de posse em computador compartilhado. A política inicial exige prova fresca verificável das duas identidades, com `auth_time` assinado e dentro da janela, ou alternativa de step-up explicitamente especificada e aprovada. Se o provedor não fornecer a prova, recusar a vinculação. A seleção de conta não substitui o step-up. Confirmar comportamento real e configuração de claims antes de habilitar. O fluxo sintético pode ser desenvolvido independentemente, com flag OFF, e a matriz deve incluir prova fresca ausente/antiga no alvo também.

## Checkpoint de implementação e validação (06/12/2026)

Este checkpoint substitui o estado histórico NÃO IMPLEMENTADO, não a matriz de aceite. Base d4191c8c, branch feat/v0141-institutional-entry-refinement. Claude Code/Sonnet executado na máquina local: 35 turnos, 261200 ms, US$0,8570328 equivalente de tabela, 41265 tokens de saída; não é cobrança adicional confirmada. Claude escreveu adapter/controller, configuração, fixture e testes; orquestrador corrigiu compilação e reforçou intent, sessão, logout e UI, e executou testes. O custo de contexto foi superior ao ideal; não repetir a análise integral.

- I01 implementado em `StudentOidcLinkAdapter`/`StudentOidcLinkController`, condicionado a OIDC + `APP_STUDENT_ACCOUNT_LINK_ENABLED` (default false, Compose e .env.example). Novo callback separado do login: `/api/student-account/link/callback/{google|microsoft}`. Cadastrar URI exata no provedor autorizado apenas no piloto. Registro clonado, PKCE, state, nonce, ID token validado pelo provider Spring, `auth_time` fresco em ambas as provas. Não provisiona conta, altera principal ou persiste authorized client. Sem permissões Graph/Classroom adicionais.
- Intent local por sessão (um JVM, TTL absoluto 5min, purge periódico, lock por objeto, consumo condicional). `start` recebe accountId próprio esperado, `status` retorna accountId e UUID opaco do intent, `confirm`/`cancel` exigem esse UUID. Não usar os IDs como prova de titularidade. Sessão e principal são reconferidos no callback após a troca de token; logout explícito invalida intent. Confirmação antiga não consome substituto. `linkVerifiedOidcIdentity` transacional continua autoritativo; nenhum histórico ou vínculo acadêmico é movido. Reinício cancela intents. Sem novo schema/dependência. Escopo single-instance; não aprovar distribuição por sticky session apenas, sem revisão de revogação e lifecycle.
- I02: interface `StudentIdentityLinkControls` em Minha conta, capability do servidor, opções configuradas, escolha, confirmação explícita e cancelamento. Rejeita resposta de outra conta, URL não HTTPS de provedor permitido, e não persiste intent em storage. Não confundir `?link=confirm` com autorização: GET status autoritativo. Remoção permanece indisponível (canRemove=false; sem botão/rota); exige política de prova da credencial remanescente, tratamento de sessões/claims e testes de revogações concorrentes. Não usar desativação de identidade como exclusão de matrícula. Não há recuperação automática nem merge.

### Evidências

Rodada inicial compilou main mas falhou no testCompile por construtor do controller; corrigido. Segunda rodada 6 unitários + 29 IT = 35 PASS. Após inclusão de teste de nonce/issuer/logout e reforços de lifecycle, rodada final 6 unitários + 30 IT = 36 PASS, zero falhas/skips: 10 LinkHttpIT, 1 LinkFlagOffHttpIT, 13 Foundation, 1 AccessMethods, 1 MicrosoftRoutes, 4 OidcRoutes. Fluxo HTTP Spring + provedor sintético RS256 real + PostgreSQL. Caso positivo preserva accountId, sessão original, sem provisionamento adicional; base anterior também prova continuidade da matrícula/links externos. Testes incluem auth_time ausente/antigo/futuro nas duas provas, origem/alvo incorretos, alvo já existente/revogado, state forjado e replay, PKCE incorreto, cancelamento, confirmação concorrente, troca de intent, sessão independente, conta desativada, CSRF, professor/anônimo, provider não permitido, flag OFF, nonce/issuer incorretos e logout sequencial. Não somar rodadas.

Frontend: primeira tipagem falhou por geração incorreta do componente; corrigido. TypeScript, lint e build aprovados. 20/20 Playwright (10 Chromium, 10 WebKit mobile, 1 worker, 0 retries, 15,1s), APIs mockadas: leitura anterior, flag/capability, confirmação exata, cancelamento, rejeição de redirect externo e intent de outra conta. Não equivale a browser E2E com IdP real. Compose config aprovado. Processos próprios encerrados, porta 3325 livre. Logs `/tmp/ramuvi-v0141-i01-final-java.log`, `/tmp/ramuvi-v0141-i01-ui-{type2,lint2,build2}.log`, `/tmp/ramuvi-v0141-i01-browser.log`. Telemetria em `$HOME/.cache/ramuvi-evidence/v0141-i01-close/`.

### Limites do aceite

A matriz de 21 casos ainda não foi integralmente demonstrada: TTL absoluto e reinício em ensaio controlado, callback concorrente (confirm concorrente foi testado), troca/rotação de sessão no mesmo navegador e logout em voo, revogação/anonimização em todas as fases, casos explícitos de assinatura/audience/exp inválidos do adapter, ausência de authorized client/token persistido e logs/proxy ainda precisam evidência específica. O Spring valida esses claims, mas isso não substitui teste. Verificar timeouts do token exchange e revisão independente antes de ativação. O OAuth code/state transitam no callback por contrato do protocolo; não registrar query/tokens em logs de aplicação/proxy. Google pode não suportar reauth forçada e os provedores reais podem não emitir auth_time; nenhum fallback por iat ou e-mail. NÃO-GO para habilitar a flag. Sem push, deploy, mudança em homologação, acesso a contas reais, novas migrations ou dependências. Remoção e recuperação supervisionada não são parte do fluxo de vinculação validado; não declarar I02 integralmente concluído. I05 dirigido, não gate global. Não ampliar para outras features.
