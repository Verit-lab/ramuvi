# Incremento corretivo: experiência da aula ao vivo

- Baseline: `1b0e2e3b7fa8564eb27791c05eef92e3e0ed340d` (V83).
- Escopo L2: nuvem, formulário, expiração e navegação; próxima evolução L3: acesso contextual a materiais e atividades.
- Preservar PR #192 (consolidação) e PR #189 (V84). Nenhuma migração ou mudança de dados em produção neste incremento.

## Entregas e critérios

- Nuvem compartilhada entre professor e projetor, sem recorte silencioso de 30 termos. Exibição proporcional por frequência. Aliases ortográficos explícitos de deepfake, cyberbullying e fake news; preservar texto bruto, contagem das respostas históricas e distinção entre expressões diferentes. Não usar agrupamento semântico ou fuzzy matching indiscriminado.
- Formulário com quantidade configurada (contrato vigente: 1–5), campos acessíveis, envio em lote/parcial e confirmação pelo estado do servidor. A ampliação para 6+ depende de revisão coordenada de validações, constraints e migração posterior à V84. Não declarar 6 suportado.
- Expiração após quatro horas: sweep com intervalo de 15s, lote de 100, bloqueio transacional da sessão e encerramento pelo fluxo existente; ator SYSTEM, evento após commit. Recuperar sessões antigas na execução do sweep. Não prometer limite instantâneo durante indisponibilidade, backlog ou falha do servidor. Não alterar regras da sessão HTTP. Preservar histórico, respostas e cleanup existente. Interface docente atualiza estado por evento ou consulta no reconnect.
- Mobile Learn com Início, Ao vivo, Jornadas e Mais. Preservar destinos secundários e guardas de identidade. Priorizar dinâmica/material atual sobre painel de atividades. Não redesenhar globalmente a interface docente neste PR.

## Evidência local (snapshot desta branch)

- Maven focal: 4 unitários + 14 integrações PostgreSQL 17, zero erros/falhas/skip. Inclui aliases históricos, preservação de respostas, fronteira temporal e sweep de sessão antiga (53h).
- Frontend: 659 unitários, typecheck e build aprovados. Lint 0 erros, 91 avisos existentes.
- E2E isolado: 3/4. Navegação Chromium e WebKit móvel PASS; roteiro preparado com nuvem e envio em lote Chromium PASS. WebKit móvel FAIL antes de chegar à nuvem: o nome da turma fica oculto no cabeçalho do projetor (cenário já identificado na auditoria anterior). Não enfraquecer seletor nem inferir aprovação do fluxo WebKit. Teste físico NOT_RUN.
- CI remota do candidato e release gates devem ser avaliados no SHA correspondente. Nenhum deploy autorizado.

## Próximos incrementos

1. Corrigir apresentação WebKit e validar reflow a 320/390 px, zoom e dispositivos físicos; conferir estados de envio/reconexão e mudanças de rodada. Revisar perda de rascunho em edições simultâneas ao reconhecimento do lote.
2. Permitir 6+ campos com migração coordenada após V84, testes de limite e compatibilidade de clientes antigos.
3. Especificar e validar o contrato de recursos da aula: material publicado acessível explicitamente ao aluno, atividades liberadas independentemente da Jornada, acesso contextual à turma/sessão, revogação e duração de disponibilidade. Reutilizar publicação de materiais e atividades existentes; não expor conteúdo anexado apenas ao professor nem conceder acesso irrestrito à biblioteca. Jornada permanece percurso sequencial; biblioteca é acervo. Definir decisão de UX e autorização antes da implementação L3.
4. Revisar fluxos do professor e aluno em Figma, preferindo melhorias incrementais e evitando reescrita. Redesign amplo fica para v0.14.
