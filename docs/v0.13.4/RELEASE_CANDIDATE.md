# v0.13.4 — candidata em desenvolvimento

V77 aditiva em branch de desenvolvimento; v0.13.3 em produção. Perfil declarativo, execução arbitrária NO-GO. Flag APP_INTERACTIVE_ENABLED=false por padrão. I3/I4 em validação local; integração com Jornadas, leitor aluno, recuperação, CI, homologação e autorização de produção pendentes. Não é release final.

## Evidências I3/I4 — 26/11/2026

- 12 testes backend focados e 12 testes de integração PostgreSQL/HTTP aprovados na revisão final. Testes incluem V77, imutabilidade SQL, CAS concorrente, verificação de hash e revalidação, limites de quantidade, professor/CSRF, sessão de aluno 403, flag OFF 404.
- 641/641 unitários frontend, TypeScript, lint sem erros (91 avisos de baseline); formatação do gate aprovada. Builds Docker backend/frontend concluídos e stack exclusivo ramuvi-v0134-verify saudável.
- E2E final 2/2 Chromium e WebKit mobile, com flag explicitamente ON apenas no stack sintético: rejeição de campo proibido, texto literal semelhante a HTML, nenhum pedido HTTP ao canário, interação local, reinício, nova revisão e arquivamento. Não representa cobertura completa de acessibilidade ou de canais de segurança.
- 82/82 testes operacionais e contrato V77/herança aprovados. Backup sintético restaurado em PostgreSQL 17 até V77 com checksum, trigger e SHA-256 de revisões validados; backup pareado de mídia vazio aprovado. Ensaio de upgrade V76→V77 com dados históricos e rollback do binário anterior ainda pendentes.
- API/renderer não conectados a Jornadas ou ao aluno. Multi-tenant, entrega offline, quotas de bytes sob concorrência e homologação física ainda não validados. Limites iniciais definidos na ADR-0087, a calibrar com uso real. Flag OFF; não habilitar HTML/JS arbitrário.
- CI oficial desta branch, integração I5/I6, gates humanos, aprovação das ADRs para release e autorização de publicação pendentes. Produção permanece v0.13.3.

## I5 — composição

Head local V78; V77 anterior inalterada. API de vínculos por slot e revisão fixa; bloqueio de publicação até I6. Testes 16 unitários focados + 44 integrações e 82 operacionais passaram. Ainda não existe UI de composição nem entrega aluno. Restore/upgrade V78 e CI oficial pendentes. Ver ADR-0088.
