# Ramuvi v0.12.4 | PR C — Recuperação segura do link de ingresso (R-08)

Data: 24/11/2026. Base: `main` @ `5c6b479`. Branch: `feat/v0124-recoverable-join-link` (worktree exclusiva).
**Estado:** implementação local com testes verdes (ver Evidências). Sem commit, push, merge ou deploy. Não é aceite de release.

## Escopo e decisão

| Item | Estado |
|---|---|
| **R-08** Link de ingresso recuperável | **Implementado atrás de flag, OFF por padrão.** Só links **novos**, emitidos com a flag ON, guardam o token cifrado (AES-256-GCM). O professor reexibe o link por ação explícita (`Recuperar link` em Gerenciar turma). |
| **R-09** Código curto (6 dígitos / 8 base32) | **PENDENTE — não implementado.** Ver seção R-09. |
| **R-02** Pré-vínculo por nome | **PENDENTE — fora desta PR.** Nada foi alterado; o nome continua sendo só sinal de colisão, nunca prova de identidade. |

Contrato preservado para links antigos: continuam válidos pelo hash SHA-256 até expirar/revogar, mas **não são recuperáveis**. A API responde `409 NOT_RECOVERABLE` e a UI orienta "gere um novo link". Não há tentativa de reconstrução.

## Desenho

- **Cifra:** `JoinLinkSecretCipher` — AES-256-GCM, IV aleatório de 96 bits por cifragem, tag de 128 bits. Payload `iv || ciphertext || tag` (60 bytes para o token de 32 caracteres).
- **AAD:** `ramuvi:classroom-join-link:v1|<linkId>|<classroomId>|<kid>`. Um cifrado copiado para outra linha/turma ou com `kid` trocado falha na autenticação.
- **Verificação dupla:** depois de decifrar, o SHA-256 do token é comparado em tempo constante com `token_hash`. Se divergir, nada é revelado.
- **Key ring com versão (`kid`):** a chave ativa cifra links novos; as demais apenas decifram. A chave fica só no ambiente, nunca no banco nem no código.
- **Falha fechada:** com a flag ON, a aplicação **não sobe** se o ring estiver vazio, se o `kid` ativo estiver ausente, duplicado ou fora de `[a-z0-9._-]{1,32}`, se a chave não for Base64, não tiver exatamente 32 bytes ou for trivial (todos os bytes iguais). As mensagens de erro nunca incluem material de chave.
- **Crypto-shredding por linha:** revogar, rotacionar (gerar novo link) e arquivar a turma zeram `token_ciphertext`/`token_key_id`. Um link expirado é zerado na primeira tentativa de reveal. Constraint `ck_classroom_join_link_revoked_shredded` impede linha revogada com cifrado.
- **Endpoint:** `POST /api/classrooms/{id}/join-link/reveal`, que exige `ROLE_TEACHER` e CSRF (regras existentes de `/api/**`). Não existe GET de reveal. Respostas: `200` com link, `404 NO_ACTIVE_LINK`, `410 EXPIRED`, `409 NOT_RECOVERABLE | CLASSROOM_INACTIVE`. **Todas** as respostas levam `Cache-Control: no-store`, `Pragma: no-cache`, `X-Robots-Tag: noindex, nofollow, noarchive` e (global) `Referrer-Policy: no-referrer`.
- **Concorrência:** o reveal usa o mesmo lock da turma (`for no key update`) que emissão e revogação. Uma rotação concorrente ocorre antes (retorna o token novo) ou depois (o token retornado era o aberto na leitura). O reveal é idempotente: não altera contadores nem o cifrado.
- **APIs comuns:** `GET /join-link` expõe somente `recoverable: boolean`. Cifrado e `kid` nunca saem do serviço. O token não aparece em headers, URL, logs nem em `join-requests`.
- **Log/auditoria:** `join-link revealed to teacher: classroom=… link=…` (INFO). Recusas por integridade ou por chave indisponível são registradas em WARN, só com identificadores.
- **Frontend:** o botão `Recuperar link` só aparece em Gerenciar turma, nunca em mount ou polling. O segredo fica apenas em estado React efêmero (`recentJoinShare` no `ArenaApp`), que já é limpo ao trocar de turma e no logout. Após recuperar, a Home volta a mostrar os atalhos existentes Copiar link / QR Code, sem card novo, fila ou configuração. O QR é gerado localmente (`qrcode`, import dinâmico) e o token não vai a terceiros. O fetch usa `cache: "no-store"` e `referrerPolicy: "no-referrer"`. Não há web storage, cookie ou URL com segredo. O segredo viaja no fragmento `#ingresso=`, que o navegador não envia em requisições nem em `Referer`.

### Riscos residuais identificados (headers/referer e outros)

1. **Modelo de autorização com professor único.** A instalação tem um único principal `ROLE_TEACHER` (`InMemoryUserDetailsManager`) e as turmas não têm dono. Por isso o cenário "professor de outra turma → 403" **não existe como principal e não foi testado**. Foram testados: anônimo 401, aluno 403, professor sem CSRF 403, turma inexistente 404. **Gate:** se houver multi-professor, o reveal precisa reutilizar a checagem de posse antes de qualquer habilitação.
2. **Token no DOM do professor.** Após o reveal, o link fica no `<input>` e no estado React. Um XSS no Teach exporia o token. Mitigações existentes: CSP/headers globais (`lib/security-headers.ts`). Esse risco já existia logo após a emissão.
3. **Referer:** o token vai no fragmento e nunca entra em `Referer`. Respostas da API com `no-referrer`. O proxy Next (`rewrites`) repassa `Cache-Control` sem cache próprio. Caddy loga URI, não corpo, e o token nunca está em URI de API.
4. **Clipboard:** copiar o link coloca o segredo na área de transferência do SO. É comportamento esperado e já existia.
5. **Ordem Flyway V74/V75** (abaixo).

## Configuração (sem valores)

| Variável | Padrão | Função |
|---|---|---|
| `APP_JOIN_LINK_RECOVERY_ENABLED` | `false` | Liga captura e reveal. Com OFF, nada é cifrado, o reveal responde 409 e as chaves são ignoradas. |
| `APP_JOIN_LINK_RECOVERY_KEYS` | vazio | Key ring `kid:base64(32 bytes)[,kid:base64...]`. |
| `APP_JOIN_LINK_RECOVERY_ACTIVE_KEY_ID` | vazio | `kid` usado para links novos. Precisa existir no ring. |

As variáveis estão em `application.yml` (`app.student-identity.join-link-recovery.*`), `compose.yaml` e `.env.example`. A funcionalidade também depende das flags já existentes do ADR-0074 (OIDC + enrollment-claim + classroom-join-links), sem as quais o controller não existe.

### Habilitação na VPS (somente após provisionar a chave)

1. Aplicar o deploy com a flag **OFF**. A migration V75 roda e é aditiva; o comportamento fica idêntico ao atual.
2. Gerar a chave **na própria VPS**: `openssl rand -base64 32`. Não colar em chat, ticket ou Git.
3. Gravar no `.env` (permissão 600) ou em um arquivo de ambiente dedicado fora do repositório:
   `APP_JOIN_LINK_RECOVERY_KEYS=k2026a:<base64>` e `APP_JOIN_LINK_RECOVERY_ACTIVE_KEY_ID=k2026a`.
4. Guardar uma cópia da chave no cofre de segredos **separado do backup do banco** (ver Backup).
5. Mudar `APP_JOIN_LINK_RECOVERY_ENABLED=true` e recriar o container do backend. Se a chave estiver inadequada, o backend **não sobe**; corrigir e repetir.
6. Smoke test: gerar um link novo, recarregar a página, clicar em Gerenciar turma → Recuperar link e conferir que o link é o mesmo. Conferir no DevTools que a resposta tem `Cache-Control: no-store`. Com um link antigo, conferir a mensagem "gere um novo link".

### Rotação de chave

1. Gerar a chave nova e adicioná-la ao ring **mantendo a antiga**: `KEYS=k2026a:<old>,k2026b:<new>`, `ACTIVE_KEY_ID=k2026b`. Reiniciar o backend.
2. Links novos passam a usar `k2026b`; links com `k2026a` continuam recuperáveis.
3. Após **30 dias** (validade máxima de um link), remover `k2026a` do ring. Links remanescentes com `k2026a` (expirados, revogados ou zerados) deixam de ser recuperáveis, mas **continuam válidos pelo hash** até expirar.
4. Em caso de comprometimento: remover a chave imediatamente. Opcionalmente, revogar os links abertos das turmas afetadas (gera novos links cifrados com a chave nova). Não há job de recifragem: a janela máxima de 30 dias torna isso desnecessário.

Consulta operacional, sem segredo: `select token_key_id, count(*) from classroom_join_links where token_ciphertext is not null group by 1;`

### Backup

- O dump do banco contém apenas cifrados. **Nunca armazenar a chave junto do dump** (mesmo bucket, mesmo arquivo ou mesmo recipient `age`). O `.env` não faz parte do `arena.sh backup`; manter essa separação.
- Perder a chave **não perde dados**: os links continuam funcionando pelo hash, apenas deixam de ser recuperáveis. A saída é gerar um link novo.
- Restaurar um backup antigo com chave atual: links com `kid` ausente do ring respondem `NOT_RECOVERABLE`, sem erro 500.

## Banco: Flyway V75 (V74 reservada à PR D)

`V75__classroom_join_link_recoverable_secret.sql` é aditiva: adiciona `token_ciphertext bytea` e `token_key_id varchar(32)`, ambas nullable (registros antigos ficam NULL), mais três checks: par cifrado/kid, tamanho entre 29 e 256 bytes, e revogado ⇒ cifrado nulo.

- **Funciona sem V74:** validado em base vazia ("Successfully applied 74 migrations … now at version v75") e no `SecurityAndMigrationIT`, que agora espera `… 72, 73, 75`.
- **Ordem com a PR D:** Flyway, por padrão, **recusa** aplicar V74 numa base que já está em V75 (`outOfOrder=false`). Ordens seguras:
  - (a) PR D antes desta PR;
  - (b) as duas no mesmo release: o Flyway aplica 74 e depois 75 normalmente.
  - Se esta PR for a produção antes da PR D, a PR D precisa de uma destas saídas: `spring.flyway.out-of-order=true` **só no deploy dela**, ou renumeração para V76.
  - Ao integrar a PR D, atualizar a lista do `SecurityAndMigrationIT` para `73, 74, 75`.

## Rollback

1. **Mais simples, sem trocar imagem:** `APP_JOIN_LINK_RECOVERY_ENABLED=false` e reiniciar o backend. Nada é cifrado e o reveal responde 409. Para eliminar os cifrados existentes:
   `update classroom_join_links set token_ciphertext = null, token_key_id = null where token_ciphertext is not null;`
2. **Voltar para a imagem anterior (sem PR C)**, mantendo V75 no banco. É **obrigatório executar antes** o `update` acima. Sem isso, o código antigo, que revoga apenas com `revoked_at`, viola `ck_classroom_join_link_revoked_shredded` e **o professor não conseguiria revogar nem gerar um link** naquela turma. O Flyway da imagem antiga ignora V75 como migração futura (padrão `*:future`), e as colunas nullable não afetam inserts antigos.
3. Reverter o schema (opcional, apenas se necessário): `alter table classroom_join_links drop constraint ck_classroom_join_link_revoked_shredded, drop constraint ck_classroom_join_link_secret_size, drop constraint ck_classroom_join_link_secret_pair, drop column token_ciphertext, drop column token_key_id; delete from flyway_schema_history where version = '75';`. Fazer isso somente com backup prévio.

## R-09 — código curto: pendente (não implementado)

Não implementado nesta PR por decisão de segurança. 6 dígitos são 10⁶ combinações; 8 base32 são cerca de 2⁴⁰. Um formato curto só é seguro com **todos** os itens abaixo, e nenhum cabe com testes adequados nesta PR:

- rate limit global e por IP/conta para tentativas inválidas, com bloqueio progressivo e persistência que sobreviva a reinício (hoje o `LoginRateLimitService` é em memória; ver PR D/sessões);
- proteção contra enumeração: resposta uniforme, sem distinguir "inexistente", "expirado" e "revogado", e sem expor o nome da turma antes da autenticação OIDC;
- expiração curta (minutos ou horas, não 30 dias) e uso limitado;
- unicidade e colisão entre códigos ativos (índice único sobre o hash do código ativo e retry na geração);
- testes de carga e brute-force distribuído.

Proposta para PR própria: código de 8 caracteres base32 sem ambíguos, TTL de até 24 h, exigindo login OIDC **antes** da tentativa, e limite global no PostgreSQL. **Não declarar R-09 concluído.**

## Arquivos alterados

Backend
- `backend/src/main/java/br/com/arenadev/identity/account/JoinLinkSecretCipher.java` (novo)
- `backend/src/main/java/br/com/arenadev/identity/account/ClassroomJoinLinkService.java`: seal na emissão, shred em revogar/rotacionar/expirar, `recoverable` no status, `reveal()`
- `backend/src/main/java/br/com/arenadev/identity/account/ClassroomJoinLinkController.java`: `POST /join-link/reveal`
- `backend/src/main/java/br/com/arenadev/classroom/ClassroomService.java`: arquivar turma também faz shred
- `backend/src/main/resources/db/migration/V75__classroom_join_link_recoverable_secret.sql` (novo)
- `backend/src/main/resources/application.yml`, `compose.yaml`, `.env.example`
- Testes: `JoinLinkSecretCipherTest` (novo), `ClassroomJoinLinkRecoveryHttpIT` (novo), `ClassroomJoinLinkHttpIT` (asserções de flag OFF), `SecurityAndMigrationIT` (V75 e colunas nullable)

Frontend
- `frontend/lib/classroom-join-link-api.ts`: `revealJoinLink`, `JoinLinkRevealError`, `recoverable`
- `frontend/components/teacher/ClassroomJoinLinkPanel.tsx`: botão `Recuperar link` e aviso para link legado
- `frontend/tests/classroom-join-link.test.ts`: 4 testes R-08
- `frontend/e2e/classroom-join-link-recovery.spec.ts` (novo)

## Aceites e evidências (locais, 24/11/2026)

| Aceite | Evidência |
|---|---|
| Só professor autenticado + CSRF revela; anônimo 401, aluno 403, sem CSRF 403, GET 404/405, turma inexistente 404 | `ClassroomJoinLinkRecoveryHttpIT.onlyAnAuthenticatedTeacherWithCsrf…` |
| `no-store`, `Pragma`, `X-Robots-Tag` e `no-referrer` em sucesso e em recusas | mesmo IT + `refusalsAreNoStoreToo` |
| Token nunca em claro no banco, nos headers ou no status; status só com boolean | mesmo IT |
| Links legados continuam válidos e não são recuperados (409) | `legacyHashOnlyLinksStayValidButAreNeverRecovered` |
| Revogação, rotação, arquivamento e expiração fazem shred; expirado retorna 410 | `revocationRotationArchiveAndExpiryShredTheCiphertext` |
| `kid` retirado, adulteração e cifrado copiado entre turmas falham fechado; `kid` antigo no ring ainda decifra | `retiredKidTampering…` |
| Corrida emissão×reveal deixa um único link aberto; reveal idempotente | `concurrentIssueAndReveal…` |
| Flag OFF: nada cifrado, reveal 409 | `ClassroomJoinLinkHttpIT` |
| Chave inadequada impede a subida; OFF sobe sem chave | `JoinLinkSecretCipherTest` (5 testes, incluindo `ApplicationContextRunner`) |
| UI: reveal só por clique, POST + CSRF, sem token em URL ou storage, QR local, Home reutiliza a memória, reload limpa; link legado orienta novo link | `classroom-join-link-recovery.spec.ts` (Chromium + WebKit mobile) e testes unitários R-08 |

Execuções:
- `mvn verify` (PostgreSQL 17 via Testcontainers):
  - 1ª execução: **228 unit OK; 263 IT com 1 falha** em `SecurityAndMigrationIT.appliesEveryMigration…`, porque a lista fixa de versões terminava em 73. A lista foi corrigida e passou a validar também a nulabilidade das colunas; o IT isolado passou (6/6).
  - 2ª execução completa: **BUILD SUCCESS**, com **229 unit e 263 IT, 0 falhas, 0 erros e 0 pulados**.
- Frontend: `typecheck` OK; `npm test` **493/493**; `build` OK; `format:check` OK; `lint` **0 erros, 98 avisos**. Os arquivos alterados não adicionam avisos: os 2 avisos do painel são idênticos aos de `HEAD`. O handoff anterior citava 97 avisos em outro SHA.
- E2E (backend real com V75 e recuperação ON com chave sintética efêmera; endpoints de ingresso mockados no navegador), em `classroom-join-link-recovery`, `classroom-join-requests-inline` e `classroom-home-responsive`: **18 passaram, 2 pulados**. Os pulados são o teste R-21, que exige `APP_CLASSROOM_HUB_ENABLED=true`, pulo pré-existente.
- **Não executados:** CI oficial, HTTPS com Google real, dispositivos físicos e E2E com OIDC real no fluxo de reveal (a segurança do reveal está coberta por IT HTTP).

## Gates antes de produção

1. Revisão independente de segurança desta PR (cifra, AAD, shredding, rollback).
2. Decidir a ordem com a PR D (V74), conforme a seção Flyway.
3. Provisionar a chave fora do banco e documentar o cofre antes de ligar a flag.
4. Manter a flag OFF até o smoke test na VPS; R-09 e R-02 seguem pendentes.
