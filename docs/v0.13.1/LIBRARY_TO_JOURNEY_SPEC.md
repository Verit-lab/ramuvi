# v0.13.1 — Biblioteca → Nova Jornada (I4–I7)

Decisão arquitetural: **ADR-0084** (Proposto).

## 1. Pontos de entrada (uma única lógica)

| Entrada | Pergunta o quê | Componente |
| --- | --- | --- |
| Biblioteca → material → **Criar Jornada** | turma de destino (se houver mais de uma) e organização | `LibraryJourneyBuilder` com `resource` fixo |
| Turma → Jornadas → Nova Jornada → **Da Biblioteca** | material (busca) e organização; a turma já é conhecida | `LibraryJourneyBuilder` com `classroomId` fixo |

"Adicionar a uma Jornada" (rascunho existente) foi preservado ao lado de "Criar Jornada". Avaliou-se um menu agrupador "Usar em Jornada": rejeitado por esconder a ação principal atrás de um clique extra e quebrar o seletor E2E existente sem ganho de clareza (duas ações, nomes distintos).

## 2. Fluxo

```text
material → turma (só se desconhecida) → organização → POST /api/content-ingestion/preview {source: LIBRARY, libraryResourceId, organization}
        → DraftReviewWorkspace (editar, reorganizar, mover entre módulos, agrupar, remover, trocar granularidade, cancelar)
        → POST /api/content-ingestion/materialize → Jornada em RASCUNHO → publicar pela turma quando desejado
```

Nada é persistido antes da confirmação. A Jornada nunca nasce publicada.

## 3. Regras de conversão (determinísticas, sem IA)

| Modo | Resultado |
| --- | --- |
| **Material integral** (`WHOLE`) | 1 módulo, 1 etapa **vinculada ao próprio material** (`libraryResourceId`); snapshot da revisão atual, do backend |
| **Estruturar em etapas** (`STRUCTURED`) | Reuso do mapeamento Markdown existente: 1º H1 → título; texto antes do 1º H2 → módulo "Apresentação"; H2 → módulo; H3 → etapa; H4–H6, parágrafos, imagens, Mermaid, HTML estático, código, tabelas, destaques e links → conteúdo da etapa; introdução de um módulo com etapas é preservada no 1º conteúdo ("Orientações do módulo") |

| Caso-limite | Comportamento |
| --- | --- |
| Sem títulos H2/H3 (menos de 2 etapas resultantes) | Mantido integral, com o motivo na prévia (nunca inventa estrutura nem descarta texto) |
| Documento extenso | Limite único de 1 milhão de caracteres (já vigente); avisos de etapa longa (> 12 000) e módulo grande (> 20) |
| Títulos repetidos | Aviso `DUPLICATE_TITLE` na revisão; nada é renomeado |
| Hierarquia inconsistente (H3 sem H2) | Módulo "Conteúdo" |
| H1 adicionais | Permanecem como `#` dentro do conteúdo |
| Títulos dentro de código (```` ``` ````/`~~~`) ou de `<aside>` | Não dividem (corrigido nesta release) |
| `LINK` | Sempre referência externa integral; nunca baixado |
| `PLAIN_TEXT` | Integral |
| Arquivado | Recusado na prévia ("Restaure-o na Biblioteca") e na materialização (404 uniforme) |
| Material só de turma (não Biblioteca) ou id desconhecido | 404 uniforme |
| Conteúdo inválido (HTML estático fora da allowlist, mídia inexistente) | Recusado na materialização com motivo; nenhuma Jornada é criada (transação) |

## 4. Segurança e integridade

- O cliente envia só `libraryResourceId` e `organization`; o **backend** lê o corpo. Na materialização, o rascunho carrega `origin {resourceId, revision}`; o backend resolve o material de novo e **recusa (409)** se a revisão mudou desde a prévia.
- Etapa integral: o corpo enviado pelo cliente é **ignorado**; o snapshot vem de `JourneyStage.materializeResource` (teste com corpo forjado).
- Só rascunhos de origem `LIBRARY` podem vincular materiais, e só a sua própria origem.
- Etapas estruturadas são cópias de turma criadas pelo canonicalizador (outline, hash, HTML estático e referências de mídia validados — ADR-0080/0081/0082). Proveniência: `source_reference = ramuvi-library:<id>#r<revisão>` e `source_content_sha256` da revisão; herdam assunto, tags, idioma e **proteção contra cópia**.
- Mídia: cada etapa referencia somente os `ramuvi-asset:` que seu texto contém; a autorização contextual (ADR-0081) deriva desse corpo — sem tabela nova, sem duplicar bytes.
- Operador docente único (ADR-0053): turmas e materiais pertencem ao mesmo professor; o isolamento entre turmas vale para **alunos** (cada Jornada/turma tem seus snapshots e matrículas; progresso, resultados e evidências nunca são copiados).

## 5. Revisões e reutilização

- O material original permanece na Biblioteca, intacto (reuso, não movimentação).
- Painel "Uso em Jornadas": etapas **vinculadas** mostram snapshot e "Atualizar snapshot" (atualização explícita, também em publicadas — contrato existente); etapas **estruturadas** mostram a revisão de origem e "Nova revisão disponível", sem atualização no lugar (recrie a estrutura a partir da revisão atual).
- Alteração posterior na Biblioteca nunca muda uma Jornada sem ação do professor (`LibraryJourneyCreationIT`).

### Ciclo completo e seus limites

Jornada → Exportar para Biblioteca (H1/H2/H3) → material → Criar Jornada (Estruturar) reproduz módulos e etapas com texto e mídia. **Não** são reconstruídos: regras de desbloqueio/conclusão personalizadas, atividades/quizzes vinculados, prazos, matrículas e progresso — nada disso está no Markdown exportado. Etapas nascem com desbloqueio sequencial e conclusão manual (padrão da materialização).

## 6. Importação do Notion (I7)

- "Importar só o texto": fluxo anterior (rascunho sem mídia, sem material permanente).
- "Com imagens (salvar na Biblioteca)": confirmação explícita → ingestão da Biblioteca (download seguro: allowlist, IP público fixado, limites) → material salvo → prévia `LIBRARY/STRUCTURED`. Relatório resumido (importadas / para revisar / não importadas), sem URLs.
- Markdown com imagens externas: nunca carregadas; leitores mostram "Imagem externa não importada"; o editor da Biblioteca lista cada uma com "Substituir por upload". A allowlist **não** foi ampliada.

## 7. Offline

Uma Jornada criada pela Biblioteca é uma Jornada comum: mesmo pacote offline v2, mesmas permissões (ADR-0073/0083). Nenhuma opção de download específica.
