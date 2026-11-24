# v0.12.4 — Integração de homologação (PRs #167, #168, #170 e #171)

Data: 24/11/2026. Base: main com PRs #166 e #169 incorporadas. Branch: integration/v0124-combined-validation.

## Contrato da versão

- **Teach:** Home sem card de ingresso; link e QR contextuais; Jornadas publicadas com acesso OFF geram aviso e confirmação; remoção de alunos e revogação/troca de link com modais; indicadores mais compactos
- **Learn:** acesso e ingresso com estados focados, conta /learn/conta, identidade OIDC diferente do nome acadêmico, pending/recusa, link expirado e erros, ajustes de largura e acessibilidade, convite efetivo retorna ao painel sem rePOST
- **Auth:** Spring Session JDBC (Flyway V74), sessão do professor e aluno com timeout explícito, controle contra fixação de sessão, redirecionamento público da OIDC
- **Ingresso:** link recuperável pelo professor por POST autorizado/CSRF, somente para novos links selados AES-256-GCM (Flyway V75); recursos OFF por padrão até provisionar chave; sem token em logs, storage ou status
- **Infra:** testes E2E Chromium/WebKit no container oficial Playwright 1.62.1, sem depender do lento apt de runner

## Evidência de integração

- Frontend: TypeScript, testes **513/513**, build e lint sem erros, executados sobre as quatro branches combinadas (em 24/11).
- Backend: gates unitários/integração individuais PR D (226/264), PR C (229/263) aprovados. O Maven verify do conjunto integrado foi iniciado nesta branch; o resultado oficial será registrado somente após a conclusão.
- Merge combinado resolveu conflitos manuais em SecurityAndMigrationIT (Flyway V74+V75) e ClassroomJoinLinkPanel (revelação de link + confirmação de troca/revogação). Sem conflitos remanescentes.

## Gates para a publicação

1. **CI oficial 4/4 no SHA exato de integração**, incluindo E2E Chromium/WebKit e PostgreSQL
2. Backup lógico de produção e restore ensaiado em Postgres 17 separado, checksum, imagens anteriores retidas e plano de retorno
3. Verificar flags e segurança no VPS, preservar APP_LIVE_MEMBER_JOIN_ENABLED=true e APP_CLASSROOM_HUB_ENABLED=false; APP_JOIN_LINK_RECOVERY_ENABLED=false até aceitação e provisionamento seguro
4. Build/deploy em release imutável por SHA, health 200, autorização 401, Flyway V75, routes /, /teach, /learn, /learn/conta; reverter no primeiro indicador de erro
5. Documentar dados, validação, riscos e flags no Notion e GitHub

## Itens não incluídos no escopo da versão

- R-02: pré-vínculo seguro por nome (atual: convite individual do professor e revisão explícita dos pedidos, sem vinculação automática); desenvolver com critérios de prova de identidade
- R-09: código curto de ingresso (requer controle distribuído de tentativas, colidência, proteção a enumeração)
- Substituição integral de modais legados R-22 (cobertas nesta versão somente ações de links e remoção de aluno)
- Login real Google em celular/desktop, aceite visual Figma e testes físicos: requerem usuário/credenciais e dispositivos, não simulados pelo CI

**Não declarar release estável sem os gates e aceites físicos.** A publicação pode ser tratada como release candidate e mantida com flags seguras.

## Verificação cruzada V74 + V75

O primeiro `mvn verify` integrado identificou **uma falha no próprio teste** `SpringSessionSchemaDriftIT`: ele exigia que a *última* versão Flyway fosse 74 e, portanto, reprovava a versão 75 mesmo com a estrutura das sessões intacta. O teste foi corrigido para verificar que a V74 foi realmente aplicada em `flyway_schema_history`, mantendo as verificações estruturais de colunas, índices, PK e FK. Nenhuma migration de produção foi alterada. O novo teste será executado no backend/CI antes de autorizar integração.
