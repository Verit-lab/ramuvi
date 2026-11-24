# Ramuvi v0.12.4 — PR D: sessão durável (R-04, R-05, R-27)

Data: 24/11/2026. Base: `5c6b479` (`main`). Branch: `feat/v0124-persistent-auth-sessions`. Decisão: [ADR-0077](../adr/ADR-0077-sessao-http-persistente-spring-session-jdbc.md) (D-6 opção a).

**Estado:** implementado e verificado localmente, **sem commit, merge ou deploy**. Não é aceite de release. Nenhum acesso à VPS ou a segredos de produção. Todos os dados de teste são sintéticos.

## 1. Análise do ponto de partida

| Item | Observado em `5c6b479` |
|---|---|
| Stack | Spring Boot 4.1.0, Spring Security 7.1.0, Java 21, PostgreSQL 17, Flyway até V73 |
| Professor | `POST /api/auth/login` (form JSON, `InMemoryUserDetailsManager`); contexto gravado em `HttpSession`; `setMaxInactiveInterval` com a preferência V59 (30–720 min, padrão 240). **Sem rotação de ID de sessão no login.** |
| Aluno | `oauth2Login` Google/Microsoft (PKCE S256, state, nonce, issuer fixo, papel `ROLE_STUDENT` só); sucesso em `/learn?connected=1` **relativo** (R-27); **nenhum timeout explícito** → 30 min do contêiner (R-05) |
| Sessão | `HttpSession` do Tomcat em memória, cookie `JSESSIONID` → todo restart desloga todos (R-04) |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Secure` = `APP_SESSION_COOKIE_SECURE` (perfil `prod`: sempre `true`); `StudentOidcConfiguration` recusa origem OIDC HTTPS sem cookie Secure |
| CSRF | `CookieCsrfTokenRepository` + cabeçalho `X-XSRF-TOKEN`; **independe da sessão** — sem mudança |
| CSP | Definida no frontend (`frontend/proxy.ts`) por página; API/WS reescritos para o backend. Sem mudança (o redirecionamento OIDC volta à mesma origem pública) |
| Atributos de sessão | `SPRING_SECURITY_CONTEXT`, pedido de autorização OAuth2 pendente, `state` das integrações Google/Microsoft/Notion do professor (strings). Todos `Serializable` |

## 2. O que mudou

| Arquivo | Mudança |
|---|---|
| `backend/pom.xml` | `spring-boot-starter-session-jdbc` (Spring Session 4.1.0, versão do BOM do Boot). Sem Redis |
| `backend/src/main/resources/db/migration/V74__spring_session_jdbc.sql` | Tabelas `spring_session` e `spring_session_attributes` (seção 3) |
| `backend/src/main/resources/application.yml` | `spring.session.jdbc.*` (`initialize-schema: never`, `cleanup-cron`, `flush-mode: on-save`, `save-mode: on-set-attribute`); `server.servlet.session.timeout: 30m`; `app.student-identity.session-timeout-minutes` |
| `config/SessionPersistenceConfig.java` | `springSessionConversionService`: serialização JDK padrão, mas atributo ilegível é descartado (novo login) em vez de HTTP 500. Log só com o tipo da exceção |
| `identity/oidc/StudentOidcLoginSuccessHandler.java` | R-05: timeout do aluno fixado no login; R-27: redireciona para `public-base-url/learn?connected=1` |
| `config/SecurityConfig.java` | Usa o handler acima; falha OIDC também redireciona à origem pública |
| `identity/oidc/StudentOidcConfiguration.java` | `requirePublicOrigin` passa a `public` (reuso da validação existente) |
| `auth/TeacherAuthController.java` | `changeSessionId()` quando já existe sessão antes do login (fixação de sessão) |
| `compose.yaml`, `.env.example`, `README.md` | Novas variáveis e documentação |
| `docs/adr/ADR-0077-…`, `docs/adr/README.md` | Decisão |
| Testes | `PersistentSessionRestartIT` (6), `SpringSessionSchemaDriftIT` (1), `StudentOidcLoginSuccessHandlerTest` (2); `SecurityAndMigrationIT` atualizado para V74/83 tabelas |

Nenhuma camada nova de autenticação: Spring Security, regras de rota, OIDC e CSRF continuam os mesmos. Frontend não alterado.

## 3. Schema V74

Cópia fiel de `org/springframework/session/jdbc/schema-postgresql.sql` do `spring-session-jdbc-4.1.0.jar`:

- `spring_session(primary_id char(36) PK, session_id char(36) NOT NULL, creation_time bigint, last_access_time bigint, max_inactive_interval int, expiry_time bigint, principal_name varchar(100) NULL)`
- índices: `spring_session_ix1` UNIQUE (`session_id`), `spring_session_ix2` (`expiry_time`, usado pela limpeza), `spring_session_ix3` (`principal_name`)
- `spring_session_attributes(session_primary_id char(36), attribute_name varchar(200), attribute_bytes bytea NOT NULL)`, PK composta, FK → `spring_session` **ON DELETE CASCADE**

Garantias:
- `spring.session.jdbc.initialize-schema=never`; o teste verifica que não existe `JdbcSessionDataSourceScriptDatabaseInitializer`.
- Ordem: a Flyway roda na inicialização do contexto; o `JdbcIndexedSessionRepository` não acessa o banco na partida (Boot também o declara dependente da inicialização do banco) e a limpeza só roda após o contexto subir. Testado partindo de banco **vazio**.
- Drift: `SpringSessionSchemaDriftIT` aplica o script do JAR em schema isolado e compara colunas/tipos/tamanhos/nulidade, índices e constraints com V74. Upgrade do Spring Session com mudança de schema → build vermelho, nova migration obrigatória.
- `ddl-auto: validate` não é afetado (tabelas não são entidades JPA).

## 4. Política de sessão

| Sessão | Inatividade | Origem |
|---|---|---|
| Sem papel (pedido OAuth2 pendente, state de integração) | 30 min | `server.servlet.session.timeout` |
| Professor | preferência 30–720 min; padrão `APP_TEACHER_SESSION_TIMEOUT_MINUTES=240` | login e `PUT /api/teacher/preferences` |
| Aluno OIDC | `APP_STUDENT_SESSION_TIMEOUT_MINUTES`, padrão **720** (12 h), aceita 30–10080; fora disso a aplicação não sobe | login OIDC |

Justificativa do padrão do aluno: R-05 é o estudo longo e o deploy; 12 h cobre turno + estudo em casa sem novo login. Dias inteiros de inatividade exigem um novo clique no Google — elevar o valor é decisão do operador (máx. 7 dias), não padrão. Não existe tempo **absoluto** de sessão (só inatividade); registrar como risco.

Escritas por requisição: em requisição autenticada há um `UPDATE spring_session` (último acesso/expiração, inatividade deslizante). Atributos só são gravados quando alterados (`save-mode: on-set-attribute`); verificado pelo `xmin` inalterado das linhas de atributos após leituras. Timeout nunca é redefinido por requisição.

Cookie: nome `SESSION` (padrão do Spring Session), valor = ID em Base64, `Path=/; HttpOnly; SameSite=Lax`, `Secure` com `APP_SESSION_COOKIE_SECURE=true` (prod força), **sem** `Max-Age` (cookie de sessão do navegador, como antes). OIDC HTTPS continua a exigir cookie Secure.

Logs: nenhum código loga ID ou cookie; o IT varre toda a saída capturada procurando IDs crus/Base64 e a senha sintética.

## 5. Configuração para a VPS (não aplicada)

Mínimo, no `.env` de produção:

```dotenv
APP_SESSION_COOKIE_SECURE=true                 # já obrigatório com OIDC HTTPS
APP_STUDENT_SESSION_TIMEOUT_MINUTES=720        # opcional; default 720
APP_SESSION_CLEANUP_CRON=0 */5 * * * *         # opcional; default
```

`compose.prod.yaml` não precisa de mudanças (herda de `compose.yaml`). Nenhum novo serviço, porta ou segredo. O usuário do banco precisa só dos privilégios que já tem (a Flyway cria as tabelas).

## 6. Impacto da primeira ativação (memória → JDBC)

- As sessões em memória do processo antigo morrem com ele (como em qualquer deploy atual). O cookie antigo `JSESSIONID` é ignorado: **todos os professores e alunos fazem login uma única vez**. Logins seguintes sobrevivem a deploys.
- Alunos no meio de um login OIDC durante o deploy recebem `/learn?error=oidc` e repetem.
- Recomendação: ativar fora do horário de aula; avisar professores.

## 7. Riscos

| Risco | Mitigação / estado |
|---|---|
| Upgrade de Spring Security muda `serialVersionUID` e torna sessões antigas ilegíveis | Conversor tolerante: novo login, nunca 500 nem outra identidade (testado) |
| Roubo do cookie dá sessão por até 12 h de inatividade (aluno) / até 12 h (professor) | HttpOnly/Secure/Lax, rotação de ID no login, logout invalida a linha no banco. Sem tempo absoluto |
| Backups do banco passam a conter sessões vivas (IDs + contexto de segurança) | Mesmo tratamento de backup cifrado do README; restaurar backup antigo pode reviver sessões não expiradas → após restauração, `TRUNCATE spring_session CASCADE` |
| Carga: um UPDATE por requisição autenticada | Escala atual (instância única, uma turma) — irrelevante; medir em staging |
| Dispositivo compartilhado de laboratório | Logout já existe; inatividade de 12 h é a escolha padrão; reduzir via env se a escola exigir |
| Revogação de StudentAccount | Inalterada: `/api/student-account/session` revalida no banco a cada chamada (ADR-0069) |

## 8. Rollback

1. **Emergência sem rebuild** (volta a sessões em memória):
   `SPRING_AUTOCONFIGURE_EXCLUDE=org.springframework.boot.session.jdbc.autoconfigure.JdbcSessionAutoConfiguration` no ambiente do backend e reiniciar. Coberto por `documentedEmergencySwitchFallsBackToInMemorySessions` (cookie volta a `JSESSIONID`, nenhuma linha gravada). Todos refazem login.
2. **Imagem anterior (v0.12.3/`5c6b479`)**: verificado localmente com a Flyway 12.4.0 do projeto — um conjunto V1–V73 **valida e migra com sucesso** sobre um banco já em V74 (o padrão `ignoreMigrationPatterns=*:future` ignora V74 aplicada). A imagem antiga sobe; as tabelas `spring_session*` ficam inertes; todos refazem login (`JSESSIONID`). Limpeza opcional, após backup: `DROP TABLE spring_session_attributes; DROP TABLE spring_session; DELETE FROM flyway_schema_history WHERE version = '74';` — só faça o DELETE se não for voltar a esta versão sem reaplicar V74. Ensaiar com cópia isolada do banco de produção antes do go-live (gate 3).
3. Revert dos arquivos desta PR (seção 2).

## 9. Evidências locais (24/11/2026, este worktree, sem commit)

- `mvn -o verify` completo em `backend/`: **BUILD SUCCESS**; surefire **226/226**, failsafe **264/264**, 0 falhas/erros/skips. PostgreSQL 17 (Testcontainers `postgres:17-alpine` local, banco isolado por classe), Flyway V1→V74.
- `PersistentSessionRestartIT` (6), aplicações reais em porta aleatória, mesmo banco:
  - professor + aluno (OIDC real com provedor de loopback): instância A inicia a autorização, instância B conclui o callback; A e B leem ambas as sessões; **todas as instâncias param** e uma nova instância C continua autenticando ambos; cada cookie só devolve sua identidade (professor 403 nas rotas de aluno e vice-versa); `principal_name` e `max_inactive_interval` (240 min / 600 min configurado) conferidos no banco; CSRF após restart: sem token 403, com token 2xx; preferência do professor altera o timeout persistido; logout de um não afeta o outro e apaga só a sua linha; nenhum ID/cookie no log;
  - inatividade: leituras não regravam atributos (`xmin`), último acesso desliza; sessão envelhecida → 401 e linha apagada; `cleanUpExpiredSessions()` remove sessão ociosa e atributos (cascade) e preserva a ativa;
  - cookie forjado / ID cru → 401; sessão anônima pré-login (30 min, sem principal) é rotacionada no login do professor;
  - `Set-Cookie` com `Secure; HttpOnly; SameSite=Lax; Path=/`, sem `Max-Age`;
  - atributo corrompido → 401 (não 500), log sem ID, novo login funciona;
  - chave de emergência → sessões em memória.
- `SpringSessionSchemaDriftIT`: V74 idêntica ao script do JAR (10 colunas, 5 índices, 3 constraints com cascade).
- **Mutações** (revertidas em seguida, árvore conferida sem resíduos): sem conversor tolerante → teste recebe 500; sem timeout do aluno → 1800 em vez de 36000; sem `changeSessionId` → ID igual; com JDBC desligado → IT de reinício falha. Os testes detectam as quatro regressões.
- Sonda de rollback (teste temporário, removido): Flyway com V1–V73 sobre banco em V74 → `validate=true`, `migrate=true`.
- Testes JS não executados: frontend não alterado.

## 10. Gates não cumpridos (NO-GO para produção até fechar)

1. CI oficial no SHA da PR (nada foi commitado/pushed).
2. Staging HTTPS com Google e Microsoft reais, Android e iPhone: login, deploy/restart do backend com aluno e professor conectados, conferir que continuam logados e que o cookie é `SESSION` Secure.
3. Ensaio de rollback (seção 8.2) com cópia do banco de produção em ambiente isolado.
4. Revisão independente de segurança (serialização JDK, ausência de tempo absoluto, padrão de 12 h do aluno) e aceite de produto do padrão de timeout (D-6).
5. Confirmar na VPS `APP_SESSION_COOKIE_SECURE=true` e as flags efetivas (R-14/R-15).
6. R-27 validado só por testes (handler e IT); instalação self-hosted sem Nginx não foi exercitada manualmente.
