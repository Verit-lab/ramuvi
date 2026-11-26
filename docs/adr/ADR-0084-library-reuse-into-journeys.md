# ADR-0084 — Reuso de materiais da Biblioteca em novas Jornadas

- **Status:** Aceito pelo responsável do projeto em 2026-11-26 (fechamento da v0.13.1, autorização A4), incluindo a revisão pontual (hashes de origem/cópia, lock compartilhado, concorrência, duplicidade, limites da proveniência, schema V76, semântica de revisão).
- **Data:** 2026-11-26
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura · dados · produto

## Contexto

A Biblioteca já exportava Jornadas e adicionava materiais a rascunhos, mas não criava uma Jornada a partir de um material. A criação de Jornadas tem uma arquitetura única (`ContentIngestionService` → `DraftReviewWorkspace` → `JourneyDraftMaterializationService`). Etapas guardam snapshot (`journey_stages.resource_snapshot_*`) de **um** recurso; não há coluna para "parte de um recurso". Mídia é autorizada pelo corpo congelado que a referencia (ADR-0081). Implantação de operador docente único (ADR-0053).

## Decisão

1. Nova origem de ingestão `LIBRARY`, resolvida e autorizada no backend: o cliente envia só o id do material e a organização; o corpo é lido no servidor.
2. **Integral:** a etapa vincula o próprio material (`journey_stages.learning_resource_id` + snapshot), reaproveitando o painel de uso e a atualização explícita existentes. O corpo enviado pelo cliente é ignorado.
3. **Estruturado:** o corpo é dividido pelo mapeamento Markdown determinístico existente (H2 → módulo, H3 → etapa); cada parte vira um recurso de turma criado pelo canonicalizador (outline, `content_sha256`, HTML estático e referências de mídia validados).
4. **Proveniência das cópias estruturadas** — colunas existentes (V32), mesma semântica de todos os caminhos de importação, em que `source_*` descreve a **origem no momento do snapshot**:

   | Coluna | Valor | Significado |
   | --- | --- | --- |
   | `source_reference` | `ramuvi-library:<id do material>#r<revisão>` | material e revisão de origem |
   | `source_snapshot_at` | instante da materialização | quando a cópia foi feita |
   | `source_content_sha256` | `content_sha256` **da revisão de origem** | identifica exatamente o conteúdo da origem |
   | `content_sha256` | hash canônico do **corpo da cópia** | o que a cópia contém de fato (pode ter sido editado, agrupado ou recortado na revisão) |

   A versão inicial desta ADR descrevia o hash da revisão, mas um ajuste da revisão independente (F4) passou a gravar o hash da cópia em `source_content_sha256`, duplicando `content_sha256` e quebrando a semântica de origem. **Corrigido:** volta a ser o hash da origem; o hash da cópia continua em `content_sha256`.
5. **Revisão** (`learning_resources.revision`) avança somente quando muda um **campo materializado no snapshot**: `body`, `format`, `source_url`, `source_label` (exatamente o que `JourneyStage.materializeResource` copia). Não avançam a revisão: título, resumo, assunto, tags, idioma (metadados) e **proteção contra cópia**. Consequências:
   - a verificação de revisão na materialização protege o **conteúdo**; uma edição só de metadados entre a prévia e a confirmação não é recusada (e não altera o que é congelado);
   - **proteção contra cópia** é lida ao vivo no Learn (`Jornada || recurso`): nas etapas **integrais** acompanha o material da Biblioteca a qualquer momento; nas cópias **estruturadas** é herdada na criação e não acompanha mudanças posteriores no material (a proteção da Jornada continua disponível);
   - assunto, tags e idioma das cópias também são herdados só na criação.
6. **Atomicidade:** o rascunho carrega `origin {resourceId, revision}`. Na materialização, o material é lido com **lock compartilhado de linha** (`SELECT … FOR SHARE`, `LearningResourceRepository.findByIdForShare`) até o commit. Assim:
   - uma edição ou arquivamento concorrente **espera** a materialização terminar;
   - uma materialização que espera uma edição/arquivamento lê o estado **já confirmado** e recusa a prévia antiga (409) ou o material arquivado (404 uniforme), sem gravar nada (transação única);
   - a revisão validada é exatamente a revisão congelada.
   Locks compartilhados são compatíveis entre si: materializações simultâneas do mesmo material não se bloqueiam nem causam deadlock. Sem schema novo.
7. **Duplicidade:** a materialização **não é idempotente**. Duas requisições iguais criam dois rascunhos independentes (verificado com PostgreSQL real). Risco avaliado como baixo (P3): só rascunhos (invisíveis para alunos, sem matrícula, progresso ou publicação), o material de origem não muda e o excedente se resolve arquivando. Mitigação aplicada, a mais simples compatível com os contratos: guarda síncrona contra envio duplo nos dois pontos de entrada (`useRef`), além do botão desabilitado; o cliente HTTP não reexecuta POST. Uma chave de idempotência persistente exigiria coluna/tabela nova e fica para quando houver evidência de duplicação real (ex.: retentativas automáticas, múltiplas instâncias).
8. Sem migration: schema V76 compartilhado com a v0.13.0. A linhagem (ADR-0079) registra a herdeira `0.13.1|76`; gate e CI escolhem o contrato pela **versão**.

## Proveniência textual: suficiência e limites

**Suficiente para os requisitos atuais** (verificado): identificar origem e revisão, informar no painel de uso que existe revisão nova (`LearningResourceUsageService`, tipo `STRUCTURED`) e auditar o conteúdo de origem pelo hash. Nenhuma decisão de **autorização** depende dela: alunos são autorizados pela Jornada/etapa e pela mídia referenciada no corpo congelado (ADR-0081); o professor é o operador único.

| Limite | Consequência hoje | Evolução quando necessária |
| --- | --- | --- |
| **Sem integridade referencial** (texto, sem FK) | A interface da Biblioteca só arquiva (`DELETE /api/library/resources/{id}` = arquivar), mas `DELETE /api/learning-resources/{id}` exclui definitivamente um recurso sem etapa **vinculada** — inclusive um material usado apenas por cópias estruturadas (que não o referenciam por FK). A referência fica órfã; as cópias continuam válidas e autocontidas (corpo, mídia e snapshots próprios) e o painel de uso deixa de listá-las | Coluna `origin_resource_id` com FK `ON DELETE SET NULL`, ou considerar cópias derivadas como uso na regra de exclusão |
| **Consulta por prefixo** (`source_reference LIKE 'ramuvi-library:<id>#r%'`, sem índice) | Varredura de `learning_resources` ao abrir o painel de uso; aceitável no volume de um professor | Índice (`text_pattern_ops`) ou coluna dedicada indexada |
| **Formato é convenção** | Renomear o prefixo exige migração de dados; parsing tolerante (revisão inválida → sem "atualização disponível") | Colunas tipadas (`origin_resource_id`, `origin_revision`) |
| **Sem marca de edição** | Não se distingue cópia editada na revisão de cópia literal (o hash da cópia sempre difere do material inteiro, pois é uma parte) | Gravar o hash da parte sugerida na prévia |
| **Múltiplos professores** | A referência não tem dono; ids UUID não colidem, mas a consulta de uso lista cópias de qualquer turma | Filtrar o uso pela tenancy do material/turma antes de habilitar múltiplos professores (ADR-0053 vigente) |
| **Atualização no lugar** | Cópias estruturadas não se atualizam; o professor recria a estrutura | `resource_snapshot_anchor` (etapa = seção de um recurso) — ver alternativas |

## Consequências

### Positivas

- Nenhuma segunda arquitetura de criação; mesma revisão, prévia e materialização.
- Mídia preservada sem duplicação física nem tabela de associação; cada etapa autoriza só o que referencia.
- Origem, revisão e hash de origem rastreáveis; revisão validada = revisão congelada, também sob concorrência.

### Custos e riscos

- Etapas estruturadas não se atualizam no lugar; proteção contra cópia e metadados das cópias não acompanham o material.
- Proveniência textual com os limites da tabela acima.
- Edições do material esperam materializações em andamento (milissegundos; transação curta).
- Materialização passou a validar HTML estático e mídia para **todas** as origens: imports com blocos inválidos são recusados com motivo.
- Requisições duplicadas criam rascunhos duplicados (mitigado na interface).

## Alternativas consideradas

### Coluna `resource_snapshot_anchor` (etapa = seção de um recurso)

Permitiria atualizar partes no lugar, mas exige migration, contrato de segmentação por âncora no backend e mudança em todos os leitores/pacotes offline. Desproporcional para esta release.

### Tabela `journey_library_origins` / colunas de origem tipadas

Integridade referencial e consultas indexadas, ao custo de migration e de preencher todos os caminhos. Sem requisito atual que dependa disso (ver tabela de limites).

### Verificação otimista sem lock (comparar revisão e seguir)

Rejeitada após teste: sem o lock, uma prévia antiga era aceita depois de uma edição já confirmada e a materialização ignorava um arquivamento concorrente (controle negativo do `LibraryJourneyConcurrencyIT`: 4 falhas).

### Chave de idempotência

Exigiria armazenamento persistente (coluna/tabela); o risco de duplicação é de baixo impacto e mitigado na interface.

### Copiar o material inteiro para cada etapa

Duplicaria texto e quebraria a granularidade pedagógica.

## Critérios de validação

- [x] `LibraryJourneyCreationIT` (integral, estruturado, hash de origem × hash da cópia, revisão alterada, vínculos forjados, mídia desconhecida, arquivado)
- [x] `LibraryJourneyConcurrencyIT` (PostgreSQL real: edição e arquivamento concorrentes nos dois sentidos, corridas não coordenadas ×8, requisições duplicadas) — falha sem o lock, passa com ele
- [x] `ContentIngestionServiceTest` (casos-limite de estrutura)
- [x] Contrato v0.13.1 exige o lock compartilhado e o hash de origem
- [x] Aceite humano do fluxo e da política de atualização de etapas estruturadas (2026-11-26)

## Relações

- ADRs relacionados: ADR-0053, ADR-0079, ADR-0080, ADR-0081, ADR-0082, ADR-0083
- Substitui: nenhum
- Substituído por: nenhum
