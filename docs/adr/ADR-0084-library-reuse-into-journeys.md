# ADR-0084 — Reuso de materiais da Biblioteca em novas Jornadas

- **Status:** Proposto (implementação na branch `integration/v0131-content-explorer-reuse`; aceite humano pendente)
- **Data:** 2026-11-26
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura · dados · produto

## Contexto

A Biblioteca já exportava Jornadas e adicionava materiais a rascunhos, mas não criava uma Jornada a partir de um material. A criação de Jornadas tem uma arquitetura única (`ContentIngestionService` → `DraftReviewWorkspace` → `JourneyDraftMaterializationService`). Etapas guardam snapshot (`journey_stages.resource_snapshot_*`) de **um** recurso; não há coluna para "parte de um recurso". Mídia é autorizada pelo corpo congelado que a referencia (ADR-0081).

## Decisão

1. Nova origem de ingestão `LIBRARY`, resolvida e autorizada no backend (o cliente envia só o id e a organização).
2. **Integral:** a etapa vincula o próprio material (snapshot da revisão), reaproveitando uso/atualização explícita existentes.
3. **Estruturado:** o corpo é dividido pelo mapeamento Markdown determinístico existente; cada parte vira um recurso de turma criado pelo canonicalizador, com proveniência textual `ramuvi-library:<id>#r<revisão>` em `source_reference` (coluna existente) e hash da revisão em `source_content_sha256`.
4. O rascunho carrega `origin {resourceId, revision}`; a materialização recusa revisão divergente (409).
5. Sem migration: schema V76 compartilhado com a v0.13.0. A linhagem (ADR-0079) registra a herdeira `0.13.1|76`; gate e CI escolhem o contrato pela **versão**.

## Consequências

### Positivas

- Nenhuma segunda arquitetura de criação; mesma revisão, prévia e materialização.
- Mídia preservada sem duplicação física nem tabela de associação; cada etapa autoriza só o que referencia.
- Origem e revisão rastreáveis e visíveis no painel de uso.

### Custos e riscos

- Etapas estruturadas não se atualizam no lugar (não há correspondência estável entre partes de revisões diferentes); o professor recria a estrutura.
- A proveniência é uma convenção textual (prefixo consultado com `LIKE 'prefix%'`); renomear o prefixo exige migração de dados.
- Materialização passou a validar HTML estático e mídia para **todas** as origens (antes não validava): imports com blocos inválidos são recusados com motivo.

## Alternativas consideradas

### Coluna `resource_snapshot_anchor` (etapa = seção de um recurso)

Permitiria atualizar partes no lugar, mas exige migration, contrato de segmentação por âncora no backend e mudança em todos os leitores/pacotes offline. Desproporcional para esta release.

### Tabela `journey_library_origins`

Redundante com `source_reference`; só se justificaria com consultas de proveniência frequentes.

### Copiar o material inteiro para cada etapa

Duplicaria texto e quebraria a granularidade pedagógica.

## Critérios de validação

- [x] `LibraryJourneyCreationIT` (integral, estruturado, revisão alterada, vínculos forjados, mídia desconhecida, arquivado)
- [x] `ContentIngestionServiceTest` (casos-limite de estrutura)
- [ ] Aceite humano do fluxo e da política de atualização de etapas estruturadas

## Relações

- ADRs relacionados: ADR-0053, ADR-0079, ADR-0080, ADR-0081, ADR-0082, ADR-0083
- Substitui: nenhum
- Substituído por: nenhum
