# ADR-0088 — Composição de recursos educacionais

- Status: decisão de composição aprovada pelo responsável em 26/11/2026; I5 backend implementado, entrega e ativação pendentes.
- Relacionadas: ADR-0081, ADR-0084, ADR-0086, ADR-0087.
- Risco L3: novas referências e fronteiras de autorização.

## Decisão

Preservar Markdown, LearningResource e o domínio de atividades e avaliações. Simuladores são recursos declarativos independentes, reutilizáveis como conteúdo exclusivo ou incorporados a Markdown. Não introduzir editor genérico de blocos ou executar scripts importados.

V78 cria journey_interactive_bindings: stage_id, slot, position, resource_id, revision. FK composta fixa a revisão existente; FK da etapa sem cascata evita perda silenciosa. Até oito posições por etapa, 64 por Jornada, IDs locais fechados. Um simulador pode aparecer em várias posições, com estado de execução independente. O texto não autoriza acesso; posição é identificada por fence Markdown reservado ramuvi-interactive cujo conteúdo é um único identificador local. CommonMark e segmentos Notion identificam fences explícitos; código comum, links e HTML não são referências. Slots duplicados, aninhados, inválidos ou extras são recusados. No modo independente, não há LearningResource associado. No híbrido, os slots devem corresponder integralmente ao snapshot Markdown, na ordem.

API docente sob flag OFF por padrão, escopo single-operator existente, CSRF, limite de corpo e no-store. Alterações somente em rascunhos, com versão esperada e lock da Jornada. Recursos novos precisam estar ativos, leitura de revisão verifica hash e contrato. Arquivamento não invalida associações existentes. Locks de recursos em ordem determinística. Publicação de rascunho com vínculos ou marcadores ainda não resolvidos bloqueada nesta fatia; trigger adicional impede publicar vínculos em binário antigo e inserir em Jornada não draft. Enquanto reconstrução, atualização de snapshot e exportações não compreenderem composição, bloquear alterações estruturais/textuais nas Jornadas vinculadas; desvinculação explícita antes da edição. A proteção de FK e trigger não substitui as regras do serviço. Não conceder progresso automaticamente.

## Próximas etapas

Editor docente com seletor e prévia contextual; inserção de slots sem UUID manual; atualização atômica do Markdown e dos vínculos, sem exigir desvinculação manual no fluxo final. Entrega pelo serviço existente de estudo (matrícula ou acesso resgatado conforme política vigente, publicação e disponibilidade); nenhuma consulta global do aluno por resourceId. Leitores devem receber somente revisões autorizadas por posição. Biblioteca pessoal, compartilhamento, projetor, reconstrução, exportação e offline exigem contratos explícitos; até lá não liberar publicação. Não enviar JSON interativo em snapshots offline legados. Preservar as atividades e avaliações existentes. Gate de publicação transitório será evoluído por nova migration aditiva depois dos testes de I6, sem reescrever V78.

## Armazenamento e atualização (proposta a validar)

A referência não copia o documento JSON: uma revisão serve várias Jornadas. V77 mantém limites de tamanho, contagem e bytes por operador. Markdown legado ainda materializa texto em cada etapa. Recomenda-se separar imutabilidade lógica de duplicação física: avaliar armazenamento endereçado por hash para corpos textuais iguais e reuso de blobs, preservando vínculos e autorização. Informar revisão nova e oferecer atualização explícita/agrupada; não seguir latest automaticamente em Jornada publicada ou em avaliação em curso. Rascunhos podem adotar revisão atual mediante confirmação. Não implementar exclusão, coleta de lixo ou retenção automática antes de medir volume, definir referências de retenção (incluindo snapshots históricos e downloads) e obter aprovação. Backup completo comprimido é independente do conceito de revisão; medir tamanho, duração, RPO/RTO e considerar retenção/backup incremental com restauração ensaiada.

## Evidência e limites

I5 backend: testes CommonMark, PostgreSQL, CAS, FK/triggers, revisão arquivada, rollback transacional e corrida vínculo/publicação. Ainda sem seletor, renderização inline, autorização aluno, ensaio de upgrade/restauração V78, CI oficial ou produção. GO para próxima fatia, NO-GO para publicação. ADR-0087 permanece válida; sua proposta de um único vínculo por etapa é refinada por esta ADR.

## Política aprovada de reutilização e atualização

A ADR-0089 refina a política dos simuladores: importação equivalente a recurso ativo reutiliza o original; edição equivalente não cria revisão; alterações geram alerta e atualização explícita das referências em rascunhos. Markdown não muda. Descarte de revisões continua condicionado a inventário e retenção aprovados.

## I5.2 — composição docente implementada

O editor de Jornada oferece Simuladores em etapas salvas, com seletor da Biblioteca, prévia do recurso e composição independente ou Markdown. Novo endpoint PUT /api/journeys/{journeyId}/stages/{stageId}/interactive/composition: snapshot Markdown local e vínculos na mesma transação, CAS da Jornada, validação do canonicalizador e das posições, flush do snapshot antes de reinstalar vínculos para respeitar V78. Nenhuma alteração do LearningResource original. Leitura da composição em snapshot consistente (REPEATABLE_READ). Preview somente após gravação; SafeMarkdown recebe mapa explícito de posições/revisões no contexto docente, sem resolver UUID a partir de markup; leitor legado sem contexto não executa. Cada posição mantém estado independente. Limite de corpo 4 MiB e texto 1 milhão de caracteres, oito posições/etapa e 64/Jornada. Inserção inicial ao final do Markdown, reposicionamento textual e ordenação de vínculos explícitos. Sem nova migration. O editor legado continua com semântica de edição do original, e operações de reconstrução/estrutura de Jornadas vinculadas continuam bloqueadas até os contratos de I6; publicação permanece NO-GO. Exportação, compartilhamento, leitor do aluno, offline, mídia no preview contextual e recuperação de upgrade/rollback ainda precisam de homologação específica.

## I6a — leitura contextual (26/11/2026)

O DTO de leitura de etapa recebe somente slots, revisão e JSON das referências da própria etapa, após os controles existentes de autorização/publicação/disponibilidade; não expõe endpoint global de recurso ao aluno. Preview autenticado do professor com no-store, leitura consistente e renderização local no leitor compartilhado. Navegação não reutiliza o conteúdo de etapa/contexto anterior. Pacote offline de Jornada com vínculos é recusado. V78 e bloqueio de publicação permanecem: ainda faltam testes de entrega efetiva a alunos em Jornadas publicadas, compartilhamento, exportação, projeção e critérios de publicação. Não inferir progresso das interações.

## Revisão do planejamento

A revisão do planejamento desdobra o antigo I6 em I6b (publicação/estudo online), I6c (autonomia/edição) e I6d (Biblioteca multimodal), seguida de I7/I8. ADR-0090, ADR-0091 e ADR-0092 são propostas de evolução; prevalecem como plano de trabalho, não como implementação ou substituição de decisões aceitas. Bloqueios V78 permanecem até as fatias respectivas.
