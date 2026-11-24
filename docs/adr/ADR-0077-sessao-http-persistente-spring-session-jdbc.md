# ADR-0077 — Sessão HTTP persistente com Spring Session JDBC

- **Status:** Proposto (implementado na branch `feat/v0124-persistent-auth-sessions`, não integrado)
- **Data:** 2026-11-24
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura | dados | segurança

## Contexto

A auditoria de 23/11/2026 (R-04, R-05, decisão D-6) confirmou que as sessões de professor e aluno são `HttpSession` em memória do Tomcat: todo restart/deploy desloga todos, e o aluno OIDC herda os 30 min padrão do contêiner. O deploy é uma única instância na VPS com PostgreSQL já existente; Redis não faz parte da stack (ADR-0002).

## Decisão

1. Persistir `HttpSession` com **Spring Session JDBC** (`spring-boot-starter-session-jdbc`, Spring Session 4.1.0 no Boot 4.1.0) usando o datasource existente. Não há camada de autenticação nova: Spring Security, OIDC, CSRF e as regras de autorização permanecem iguais.
2. O schema é da **Flyway V74**, cópia fiel do `schema-postgresql.sql` do JAR. `spring.session.jdbc.initialize-schema=never`. `SpringSessionSchemaDriftIT` compara V74 com o script do JAR instalado.
3. Tempos explícitos de inatividade:
   - sessão sem papel (pedido OAuth2 em andamento, state de integrações): 30 min (`server.servlet.session.timeout`);
   - professor: preferência existente (30–720 min, padrão `APP_TEACHER_SESSION_TIMEOUT_MINUTES=240`), gravada na sessão no login e ao alterar a preferência;
   - aluno OIDC: `APP_STUDENT_SESSION_TIMEOUT_MINUTES`, padrão 720 (12 h), limite 30–10080, fixado uma vez no login.
4. Atributos desserializáveis de builds incompatíveis são descartados (novo login), nunca HTTP 500, nunca outra identidade.
5. Rotação do ID de sessão no login do professor (o aluno já é rotacionado pelo Spring Security).
6. R-27: após login OIDC, redirecionamento à `APP_STUDENT_OIDC_PUBLIC_BASE_URL` validada, não ao host interno.

## Consequências

### Positivas

- Deploy/restart não desloga professor nem aluno; duas instâncias no mesmo banco compartilham sessões.
- Tempos de sessão do aluno explícitos e configuráveis.

### Custos e riscos

- Uma escrita (`UPDATE spring_session`) por requisição autenticada para o `LAST_ACCESS_TIME` (inatividade deslizante). Atributos não são regravados em leituras.
- Serialização JDK: upgrade de Spring Security pode invalidar sessões antigas (mitigado: novo login, não erro).
- Cookie muda de `JSESSIONID` para `SESSION`: primeira ativação exige um novo login único.
- Não há tempo absoluto máximo de sessão; apenas inatividade.

## Alternativas consideradas

- **Redis (Spring Session Data Redis):** novo serviço operacional na VPS; rejeitado (D-6).
- **Manter memória:** não resolve R-04.
- **Tokens próprios/remember-me:** nova camada de autenticação; desnecessária.

## Critérios de validação

- [x] IT de reinício completo e de duas instâncias simultâneas no mesmo banco (professor e aluno OIDC reais).
- [x] Expiração por inatividade, limpeza agendada, cookies, CSRF, isolamento entre usuários, ausência de ID em log.
- [x] Teste de drift do schema contra o JAR.
- [ ] Ensaio em staging HTTPS com Google real e rollback (ver `docs/v0.12.4/PR_D_HANDOFF.md`).

## Relações

- ADRs relacionados: ADR-0002, ADR-0053, ADR-0069
- Substitui: nenhum
- Substituído por: nenhum
