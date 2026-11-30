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


## Continuidade — interface aprovada (30/11/2026)

Baseline PR #193, head a24ca8c. A2 local e atualização do PR existente; sem merge, deploy, migração ou alteração da VPS. Notion consultado: a direção dos quatro domínios permanece coerente, mas o status da página ainda é v0.11.1. As imagens conceituais aprovadas nesta conversa orientam as alterações; não se trata de uma nova aprovação formal no Figma.

### Entregas

- Seções Dinâmica, Materiais e Atividades no ingresso ao vivo compartilhado por /join e /learn/live; botões com estado acessível, painéis mantidos montados, atualização das atividades ao selecionar sua seção. Remoção da marca redundante após ingresso e cabeçalho compacto. Material continua condicionado à publicação atualmente autorizada pelo palco; nenhum acesso a publicação revogada.
- Prévia docente de 1–5 campos acompanha o seletor, localizada no formulário de configuração. Contador docente explicita limite de 4h. Reconciliação do rascunho da nuvem usa respostas efetivamente reconhecidas pelo servidor, sem descartar as demais quando um lote contém variantes duplicadas. Servidor continua autoridade de contagem e normalização.
- ADR-0097 formaliza a exceção de quatro horas solicitada pelo responsável. Contrato histórico de ADR-0076 proibia qualquer scheduler de sessão; mantido para versões anteriores. Somente o sucessor registrado 0.13.4 admite LiveSessionExpirySweep, com limite e ator específicos; testes negativos para scheduler adicional, duração divergente, versão incorreta e ausência do sweep. A extensão a um novo herdeiro exige decisão explícita. Aceite formal da release continua NO-GO.
- Não implementados: mais de cinco respostas (exige coordenação de schema com V84); acesso persistente a materiais fora do palco; redesign docente integral; operações destrutivas sobre respostas. Não conceder acesso irrestrito à biblioteca nem alterar Jornada para substituir uma aula.

### Evidências

| Gate | Estado | Escopo |
| --- | --- | --- |
| Frontend unitário | PASS | 660/660 na árvore final local |
| TypeScript e build | PASS | após revisão da prévia e inclusão dos novos cenários |
| ESLint | PASS | 0 erros, 91 avisos existentes |
| Operações | PASS | 83/83 no snapshot com alteração contratual; contrato V83 e metadados preservados |
| E2E focal anterior | PASS | 6/6 no snapshot intermediário: Chromium/WebKit, navegação, atividade mobile e roteiro/nuvem com alternância de seções e preservação do rascunho; projetor testado em viewport 1280x800 |
| E2E final ampliado | BLOCKED | canal remoto bloqueou a invocação antes da execução; prévia a 1280/390/320 e deduplicação em lote adicionadas, sem aprovação comportamental no snapshot final |
| Backend | Evidência anterior | 4 unitários e 14 integrações selecionadas no incremento anterior, código Java não modificado nesta fatia |
| CI | BLOCKED no head anterior | workflow obrigatório ci.yml, run 46477164595, head a24ca8c; jobs não iniciaram por faturamento, downstream skipped; verificar novo head |
| Piloto físico | NOT_RUN | Safari/iOS e Android físicos, zoom e acessibilidade manual |

Não equiparar aprovação do snapshot intermediário à CI do SHA final. Nenhuma medição de economia de tokens ou promoção de maturidade. Reutilizar as evidências dos logs locais sem publicar dados pessoais, caminhos de skills privados ou conteúdo dos contratos.

### Próximo incremento (L3)

Separar concessão de material para a aula da projeção momentânea. Alternativa recomendada: ação docente explícita de disponibilizar/retirar material na aula, snapshot/revisão imutável e escopo de autorização por sessão e participante, preservando os contratos de revogação do palco. Definir duração da concessão e acesso após encerramento antes de implementar; negar acesso entre turmas, após revogação e por código expirado; testar mudanças de etapa, cache, mídia, interatividade e concorrência. Reutilizar a entrega de atividades existente e evitar nova biblioteca. Após V84, especificar limite superior de respostas, migration aditiva e compatibilidade dos clientes. Validar visualmente criação e projeção com volume representativo de termos. Gate de produção: inventariar sessões vencidas, comunicar encerramento automático e autorizar ativação; rollback não reabre sessões já finalizadas.

## Continuidade L3 — materiais disponíveis durante a aula (30/11/2026)

Baseline: PR #193, f45d3c1a0de11a833e591fc711034d149489a24c. Candidata isolada `feat/live-session-materials`, dependente da revisão da V84 do PR #189. ADR-0098 define concessão independente sobre snapshot da Biblioteca; não confundir vínculo docente, projeção e autorização de consulta. Não cria Jornada, Biblioteca paralela nem link público. Limite inicial de 20 materiais ativos, decisão operacional reversível. Leitura autenticada por token de participante, código ativo, matrícula e sessão, mídia referenciada; retirada, arquivo e fim da aula impedem novas requisições. A lista do aluno é atualizada a cada oito segundos enquanto visível; conteúdo não persistido offline.

Evidências do candidato local:
- Maven focal: 4 testes unitários e 31 integrações (LiveLessonMaterialIT 4, MaterialPublicationIT 11, ContentMediaIT 9, WordCloudIT 7), todos PASS, PostgreSQL 17.11 em bancos descartáveis. V85 aplicada em bancos novos sem V84. Não equivale a ensaio de upgrade da produção.
- Falhas intermediárias preservadas: ciclo de injeção de dependências corrigido pela separação de mutações do repositório; teste concorrente detectou now() anterior a granted_at, corrigido com clock_timestamp() e preservação da constraint. Novo teste de concorrência PASS.
- Frontend: 660 unitários PASS, typecheck PASS, build PASS, lint 0 erros e 91 avisos. E2E novo e regressão da nuvem adicionados/ajustados; invocação da instância descartável bloqueada pelo canal remoto antes da execução. Não houve teste visual final nem teste em dispositivo físico.
- Contrato v0.13.4: rejeição esperada da V85; gate intencionalmente NO-GO. Rejeita qualquer migração numérica acima de V83 (inclusive lacuna). A suíte operacional histórica completa não foi executada nessa candidata; precisa reconciliar o novo sucessor, sem mascarar falhas.
- CI do PR #193 em f45d3c1 confirmada BLOCKED por faturamento (run 46480445991, backend job 142066003658). CI da nova branch deve ser aferida pelo SHA exato. Sem merge, sem tag, sem deploy, sem alteração em banco real.

Próximo gate: integrar/reconciliar V84 antes de V85; definir release sucessora e atualizar sua cadeia de contratos, validar migrações com base V83 populada, backup/restore e compatibilidade; validar E2E Chromium/WebKit, concessões com composição interativa e corrida em condições adicionais. Depois ampliar o limite de respostas da nuvem e continuar reorganização docente. Sem homologação das skills ou alegação de economia de tokens.
