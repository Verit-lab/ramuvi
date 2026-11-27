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

## I5.4 — reutilização e atualização explícita (26/11/2026)

- ADR-0089: importação semanticamente equivalente à revisão atual de recurso ativo reutiliza original (200; criação 201), edição equivalente é no-op. Sem fusão de identidades, reativação automática, GC ou refatoração Markdown. V78 inalterada.
- API docente paginada de uso, atualização individual/em lote de até 64 vínculos de rascunhos, CAS da revisão original/atual e updatedAt da Jornada, rollback integral em conflitos; CSRF, no-store, flag OFF. Gestão pela Biblioteca.
- 13 testes unitários backend focados, 49 integrações PostgreSQL/HTTP (incluindo importações concorrentes, atualização seletiva, conflito e atomicidade), 641 unitários frontend, TypeScript, lint 0 erros/91 avisos preexistentes. Pequeno ajuste posterior no mapeamento JDBC validado pelo build Docker e E2E de importação equivalente. Contrato histórico V78 aprovado.
- Stack sintético V78 saudável, build Docker concluído. E2E final 2/2 (Chromium/WebKit mobile): importação idêntica, duas Jornadas com mesmo simulador, atualização na Biblioteca e alerta, atualização seletiva confirmada, consulta dos vínculos e preservação do renderer/arquivamento.
- Sem deduplicação física global entre revisões, descarte automático, entrega contextual ao aluno, UI de composição na Jornada ou CI oficial. V78 e flag OFF preservadas; produção permanece v0.13.3. NO-GO para publicação.

## I5.2 — 26/11/2026

Composição docente independente/híbrida sob flag OFF; 13 unitários focados e 50 integrações backend aprovados, incluindo atomicidade e preservação do original; ajuste posterior de isolamento de leitura compilado no build Docker e exercitado por HTTP/E2E. 641 unitários frontend, TypeScript, lint 0 erros/91 avisos de baseline. E2E 4/4 nos dois motores (reutilização, atualização explícita, composição independente/híbrida, duas instâncias isoladas, publicação bloqueada). Stack sintético saudável. Backup PostgreSQL 17 restaurado até V78, hashes/triggers e mídia pareada (0 objetos) validados. CI oficial, upgrade V76→V78 com dados históricos, rollback do binário anterior, autorização e entrega aluno, exportação/offline, preview contextual com mídia e aceite físico pendentes. Sem alteração da VPS; NO-GO para publicação interativa.

## I6a e Arena — 26/11/2026

- 646/646 unitários frontend, TypeScript aprovado, lint sem erros (92 avisos, 91 baseline e um adicional no reset contextual do leitor). 13 testes específicos e 51 integrações backend aprovados; ajuste posterior no controller de preview no-store compilado e exercitado pelo Docker/E2E. Contrato V78 aprovado.
- Builds backend/frontend e stack sintético saudáveis. E2E 4/4 recursos interativos/preview contextual e 2/2 Arena (Chromium/WebKit mobile); os primeiros testes Arena falharam por seletores/navegação obsoletos, corrigidos. Áudio observado pela instrumentação de osciladores Web Audio, não por caixa de som física. Colagem JSON compacto com fence e rejeição de sintaxe inválida exercitadas. O JSON exato relatado pelo professor não foi fornecido; causa específica não confirmada.
- Gate de publicação interativa V78 e flag OFF mantidos. I6 parcial; CI oficial, entrega a aluno real, compatibilidade de compartilhamento/exportação/projeção, homologação física de áudio e demais gates pendentes. Produção não alterada.
