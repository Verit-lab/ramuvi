# I5.2b — Equipes no Teach

04/12/2026. Base 11679755, PR #212. ADR-0099 revisão 2 / D8. Implementação local e testes, sem aceite visual final ou promoção.

## Implementação

- A capacidade aditiva sessionTeams em /api/teacher/capabilities é derivada da flag backend existente (default OFF). Ausência, erro e valores diferentes de true não habilitam Teams. Rota docente e CSRF existentes. Não há flag independente no frontend.
- O registro e drawer de Organizar turma foram reutilizados: quando habilitado, o rótulo é Equipes. Formação automática usa o POST de grupos existente (histórico de pares); composição manual usa PUT existente. Tamanhos de 1 a 12 participantes disponíveis. Grupos coletivos entre 2 e 12 podem ter identidade; grupo único, mais de 12 grupos ou organização exclusivamente individual ficam sem equipes. Não se simula a equipe em cliente.
- GET /api/sessions/{id}/teams apenas quando a ferramenta está aberta e capacidade ativa. Resposta escopada à sessão e composição; requisição abortada ao sair/trocar contexto. Identidade só aparece para composição persistida correspondente; rascunho de composição não permite editar identidade. PATCH explícito de nome até 40 caracteres, cor e forma fechadas; erro mantém rascunho. Ícones de forma e nome não dependem da cor. Paleta de ícones preliminar, não homologada no Figma.
- Reorganização mantém identidade por posição conforme servidor e não reatribui XP. Ingressantes presentes não atribuídos podem entrar em um grupo; ausentes podem ser retirados da composição manual. Sem nova partição de domínio. Confirmação para substituir composição não salva.
- Correção de domínio: todos os grupos unitários (formato individual automático ou manual) não geram identidades coletivas. Antes podiam ser criadas equipes unitárias indevidamente. Arquivamento e ledger mantidos. Flag OFF conserva comportamento de grupos legado.
- Escopo não inclui novo algoritmo de distribuição, copiar equipes de aulas anteriores, configuração de placar, projeção coletiva, equipe do aluno ou refatoração das demais dinâmicas.

## Evidências

- 744/744 unitários frontend, TypeScript e build de produção aprovados; lint escopado 0 erros, 17 avisos nos componentes existentes.
- 12 unitários backend direcionados e 19/19 IT PostgreSQL: autorização HTTP/CSRF, capacidade ON/OFF, formação, individual, concorrência, snapshots e Quiz.
- 4/4 cenários Playwright com API/WS simulados, Chromium e WebKit, 320/390/768/1440: edição e persistência de identidade, atribuição de ingressante, composição salva, indisponibilidade da edição durante rascunho, Escape, capacidade OFF sem consulta Teams. Primeira rodada falhou por seleção de label; segunda por asserção que aceitava prévia antes do PATCH. Corrigidos para combobox acessível e botão pós-persistência, mantendo critérios. Testes não comprovam toque físico nem E2E autenticado integrado. Servidor dev isolado encerrado.
- CI da base 47417250208 reprovada em dois segundos; não presumir causa. Sem evidência de CI verde no SHA novo.

## Gates e próximos passos

I5.3: Teach/placar por equipe, modo OFF, Top 5 anônimo opt-in e projetor, ausência de exposição individual e entrega WS/reconexão. I5.4: Learn própria equipe. I5.5: fluxo real, autorização, acessibilidade, projetor físico, regressões, testes de carga, migração e CI. Curadoria e Lousa continuam como piloto separado, nenhuma remoção funcional. Sem migration, dependências, ativação de flags, merge, deploy ou alterações na VPS. NO-GO release.
