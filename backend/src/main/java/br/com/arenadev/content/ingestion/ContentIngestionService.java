package br.com.arenadev.content.ingestion;

import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.content.LearningResource;
import br.com.arenadev.content.LearningResourceFormat;
import br.com.arenadev.content.LearningResourceRepository;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class ContentIngestionService {
    private final ClassroomRepository classrooms;
    private final JourneyDraftAiProvider aiProvider;
    private final ContentFileExtractionService fileExtraction;
    private final JourneyStructureFallbackService structureFallback;
    private final ContentSourceAdapterRegistry sourceAdapters;
    private final LearningResourceRepository resources;
    private final MarkdownSourceAdapter markdownAdapter;

    public ContentIngestionService(
            ClassroomRepository classrooms,
            JourneyDraftAiProvider aiProvider,
            ContentFileExtractionService fileExtraction,
            JourneyStructureFallbackService structureFallback,
            ContentSourceAdapterRegistry sourceAdapters,
            LearningResourceRepository resources,
            MarkdownSourceAdapter markdownAdapter
    ) {
        this.classrooms = classrooms;
        this.aiProvider = aiProvider;
        this.fileExtraction = fileExtraction;
        this.structureFallback = structureFallback;
        this.sourceAdapters = sourceAdapters;
        this.resources = resources;
        this.markdownAdapter = markdownAdapter;
    }

    public Capabilities capabilities() {
        return new Capabilities(
                aiProvider.isConfigured(),
                List.of("SEQUENCE", "PROJECT", "EXAM_PREP", "CHALLENGE"),
                List.of("TEXT", "MARKDOWN"),
                fileExtraction.supportedExtensions(),
                true,
                true
        );
    }
    public DraftView preview(PreviewRequest request) {
        validateClassroom(request);
        ContentIngestionSource source = Objects.requireNonNull(
                request.source(),
                "Fonte de criação é obrigatória."
        );
        return switch (source) {
            case AI -> aiProvider.generate(request);
            case TEMPLATE -> fromTemplate(request);
            case TEXT, FILE, MARKDOWN, NOTION -> importDocument(request, sourceAdapters.normalize(request));
            case URL -> fromLink(request);
            case LIBRARY -> fromLibrary(request);
        };
    }

    private DraftView importDocument(PreviewRequest request, NormalizedDocument document) {
        if (request.source() == ContentIngestionSource.NOTION && document.blocks().isEmpty()) {
            return fromNormalizedNotion(request, document);
        }
        if (request.importOrganization() == ImportOrganization.WHOLE || request.importOrganization() == ImportOrganization.CUSTOM) {
            String body = request.content();
            if (body == null || body.isBlank()) body = normalizedMarkdown(document);
            else if (request.source() == ContentIngestionSource.MARKDOWN || request.source() == ContentIngestionSource.NOTION)
                body = MarkdownSourceAdapter.flattenNotionToggles(body);
            String title = ContentIngestionLimits.suggestedTitle(valueOr(document.title(),
                    valueOr(request.title(), "Material de estudo")));
            return new DraftView(title, valueOr(request.description(), "Material importado para revisão."),
                    document.provenance().source(), document.provenance().sourceLabel(),
                    List.of(section("Conteúdo", null, new DraftItem(title, summarize(body, 180),
                            DraftItemType.CONTENT, body, request.source() == ContentIngestionSource.NOTION ? document.provenance().sourceUrl() : null))),
                    new StructureAnalysis("DETERMINISTIC", 1.0, false,
                            request.importOrganization() == ImportOrganization.CUSTOM
                                ? "Material integral. Adicione módulos e divida o conteúdo durante a revisão."
                                : "Material integral preservado em uma etapa."));
        }
        DraftView deterministic = switch (request.source()) {
            case TEXT, FILE -> fromNormalizedText(request, document);
            case MARKDOWN -> fromNormalizedMarkdown(request, document);
            case NOTION -> fromNormalizedNotion(request, document);
            default -> throw new IllegalArgumentException("Fonte não suportada para organização de conteúdo.");
        };
        if (request.importOrganization() != ImportOrganization.AI_ASSISTED) return deterministic;
        String source = valueOr(request.content(), normalizedMarkdown(document));
        // Only an explicit request may send imported text to the configured provider.
        var aiRequest = new PreviewRequest(request.classroomId(), request.source(), request.title(),
                request.description(), request.templateKey(), source, request.sourceUrl(), request.sourceLabel(),
                null, null, ImportOrganization.AI_ASSISTED);
        var outcome = structureFallback.improveIfUseful(aiRequest, deterministic,
                new JourneyStructureFallbackService.StructureAssessment(0.5, true,
                    "Assistência de IA solicitada pelo professor."));
        DraftView result = outcome.draft();
        if (outcome.aiUsed()) return new DraftView(result.title(), result.description(), result.source(),
                result.sourceLabel(), result.sections(), result.structureAnalysis(), result.origin(), source);
        return new DraftView(deterministic.title(), deterministic.description(), deterministic.source(),
                deterministic.sourceLabel(), deterministic.sections(),
                new StructureAnalysis("DETERMINISTIC", 0.5, false,
                        "Assistência de IA indisponível ou inválida. O material determinístico foi preservado."),
                deterministic.origin());
    }

    private static String normalizedMarkdown(NormalizedDocument document) {
        return document.blocks().stream().map(block -> block instanceof NormalizedDocument.Heading h
                ? "#".repeat(h.level()) + " " + h.text() : block.text())
                .collect(java.util.stream.Collectors.joining("\n\n"));
    }

    /**
     * v0.13.1 I4/I5: a Journey draft from a Library material. The material is resolved here
     * (never taken from the client). WHOLE keeps one stage linked to the material; STRUCTURED
     * reuses the Markdown mapping (H2 → module, H3 → stage, intro preserved). A material that
     * cannot be divided without inventing structure stays whole, with the reason shown.
     */
    private DraftView fromLibrary(PreviewRequest request) {
        LearningResource resource = requireReusableLibraryResource(request.libraryResourceId());
        LibraryOrigin origin = new LibraryOrigin(resource.getId(), resource.getRevision(), resource.getTitle());
        String description = valueOr(request.description(),
                valueOr(resource.getSummary(), "Jornada criada a partir de um material da Biblioteca."));
        String label = resource.getTitle();
        boolean structuredRequested = request.organization() == LibraryOrganization.STRUCTURED;
        String reason;
        if (structuredRequested && resource.getFormat() == LearningResourceFormat.MARKDOWN && resource.getBody() != null) {
            NormalizedDocument document = markdownAdapter.normalize(new PreviewRequest(
                    request.classroomId(), ContentIngestionSource.MARKDOWN, null, null, null,
                    resource.getBody(), null, label));
            List<DraftSection> sections = mapNormalizedMarkdown(document);
            int items = sections.stream().mapToInt(section -> section.items().size()).sum();
            var slots=br.com.arenadev.content.InteractiveSlots.extract(resource.getBody());
            var partition=sections.stream().flatMap(section->section.items().stream())
                    .flatMap(item->br.com.arenadev.content.InteractiveSlots.extract(item.body()).stream()).toList();
            if (items >= 2 && items <= 40 && slots.equals(partition)) {
                return new DraftView(
                        valueOr(request.title(), valueOr(document.title(), resource.getTitle())), description,
                        ContentIngestionSource.LIBRARY, label, sections,
                        new StructureAnalysis("DETERMINISTIC", 0.9, false,
                                "Etapas sugeridas pelos títulos do material (H2 → módulo, H3 → etapa) · revisão "
                                        + resource.getRevision() + " da Biblioteca."),
                        origin);
            }
            reason = "O material não tem uma divisão adequada em até 40 etapas; ele foi mantido integral.";
        } else if (structuredRequested) {
            reason = resource.getFormat() == LearningResourceFormat.LINK
                    ? "Recursos externos permanecem como referência e são usados integralmente."
                    : "Textos simples não têm títulos para dividir; o material foi mantido integral.";
        } else {
            reason = "Material integral em uma etapa · snapshot da revisão " + resource.getRevision() + " da Biblioteca.";
        }
        boolean link = resource.getFormat() == LearningResourceFormat.LINK;
        DraftItem item = new DraftItem(
                resource.getTitle(),
                summarize(valueOr(resource.getSummary(), valueOr(resource.getBody(), "")), 180),
                link ? DraftItemType.EXTERNAL_RESOURCE : DraftItemType.CONTENT,
                resource.getBody(),
                resource.getSourceUrl(),
                resource.getId());
        String title = valueOr(request.title(), resource.getTitle());
        return new DraftView(title, description, ContentIngestionSource.LIBRARY, label,
                List.of(new DraftSection(title, null, List.of(item))),
                new StructureAnalysis("DETERMINISTIC", 1.0, false, reason), origin);
    }

    /** Library materials only (visible, not archived); anything else answers the same 404. */
    private LearningResource requireReusableLibraryResource(UUID id) {
        if (id == null) throw new IllegalArgumentException("Selecione um material da Biblioteca.");
        LearningResource resource = resources.findById(id)
                .filter(found -> found.isLibraryVisible() || found.getArchivedAt() != null)
                .orElseThrow(() -> new ResourceNotFoundException("Material da Biblioteca não encontrado."));
        if (resource.getArchivedAt() != null || !resource.isLibraryVisible()) {
            throw new IllegalArgumentException("Material arquivado. Restaure-o na Biblioteca para reutilizá-lo.");
        }
        return resource;
    }

    private void validateClassroom(PreviewRequest request) {
        if (request == null || request.classroomId() == null) {
            throw new IllegalArgumentException("Turma é obrigatória.");
        }
        if (!classrooms.existsById(request.classroomId())) {
            throw new ResourceNotFoundException("Turma não encontrada.");
        }
    }

    private DraftView fromTemplate(PreviewRequest request) {
        String key = clean(request.templateKey());
        if (key == null) key = "SEQUENCE";
        return switch (key.toUpperCase(Locale.ROOT)) {
            case "PROJECT" -> projectTemplate(request);
            case "EXAM_PREP" -> examTemplate(request);
            case "CHALLENGE" -> challengeTemplate(request);
            default -> sequenceTemplate(request);
        };
    }
    private DraftView sequenceTemplate(PreviewRequest request) {
        String title = valueOr(request.title(), "Nova jornada");
        return new DraftView(
                title,
                valueOr(request.description(), "Sequência progressiva de aprendizagem."),
                ContentIngestionSource.TEMPLATE,
                "Sequência de aulas",
                List.of(
                        section("Começar", "Introduza o tema e ative conhecimentos prévios.",
                                item("Contexto e objetivos", DraftItemType.CONTENT),
                                item("Conhecimentos prévios", DraftItemType.CONTENT)),
                        section("Desenvolver", "Avance do conceito para a aplicação.",
                                item("Conteúdo principal", DraftItemType.CONTENT),
                                item("Aplicação guiada", DraftItemType.CONTENT)),
                        section("Consolidar", "Verifique compreensão e aplicação.",
                                item("Síntese do desafio", DraftItemType.CONTENT))
                )
        );
    }

    private DraftView projectTemplate(PreviewRequest request) {
        String title = valueOr(request.title(), "Projeto integrador");
        return new DraftView(
                title,
                valueOr(request.description(), "Jornada orientada à construção de um produto ou solução."),
                ContentIngestionSource.TEMPLATE,
                "Projeto integrador",
                List.of(
                        section("Descoberta", null,
                                item("Problema e contexto", DraftItemType.CONTENT),
                                item("Definição de escopo", DraftItemType.CONTENT)),
                        section("Construção", null,
                                item("Construção inicial", DraftItemType.CONTENT),
                                item("Revisão da construção", DraftItemType.CONTENT)),
                        section("Entrega", null,
                                item("Síntese do projeto", DraftItemType.CONTENT))
                )
        );
    }
    private DraftView examTemplate(PreviewRequest request) {
        String title = valueOr(request.title(), "Preparação para avaliação");
        return new DraftView(
                title,
                valueOr(request.description(), "Revisão orientada por diagnóstico, prática e checkpoint."),
                ContentIngestionSource.TEMPLATE,
                "Preparação para avaliação",
                List.of(
                        section("Diagnóstico", null,
                                item("Mapa de conhecimentos prévios", DraftItemType.CONTENT)),
                        section("Revisão", null,
                                item("Conceitos essenciais", DraftItemType.CONTENT),
                                item("Revisão orientada", DraftItemType.CONTENT)),
                        section("Verificação", null,
                                item("Síntese para avaliação", DraftItemType.CONTENT))
                )
        );
    }

    private DraftView challengeTemplate(PreviewRequest request) {
        String title = valueOr(request.title(), "Estudo orientado por desafios");
        return new DraftView(
                title,
                valueOr(request.description(), "Percurso de estudo orientado por problemas e estratégias de resolução."),
                ContentIngestionSource.TEMPLATE,
                "Estudo orientado por desafios",
                List.of(
                        section("Preparação", null,
                                item("Briefing do desafio", DraftItemType.CONTENT)),
                        section("Missões", null,
                                item("Análise do desafio", DraftItemType.CONTENT),
                                item("Estratégias de resolução", DraftItemType.CONTENT)),
                        section("Fechamento", null,
                                item("Síntese do desafio", DraftItemType.CONTENT))
                )
        );
    }
    public DraftView previewFile(UUID classroomId, String title, org.springframework.web.multipart.MultipartFile file) {
        return previewFile(classroomId, title, file, null);
    }

    public DraftView previewFile(UUID classroomId, String title, org.springframework.web.multipart.MultipartFile file,
                                 ImportOrganization organization) {
        if (classroomId == null) throw new IllegalArgumentException("Turma é obrigatória.");
        if (!classrooms.existsById(classroomId)) throw new ResourceNotFoundException("Turma não encontrada.");
        ContentFileExtractionService.ExtractedFile extracted = fileExtraction.extract(file);
        PreviewRequest request = new PreviewRequest(
                classroomId, extracted.source(), title, null, null, extracted.content(), null, extracted.filename(), null, null, organization
        );
        NormalizedDocument document = sourceAdapters.normalize(request);
        return importDocument(request, document);
    }

    private DraftView fromNormalizedText(PreviewRequest request, NormalizedDocument document) {
        List<TextBlock> blocks = document.blocks().stream()
                .map(block -> new TextBlock(block.text(), block instanceof NormalizedDocument.Heading))
                .toList();
        DraftView deterministic = fromTextBlocks(request, document, blocks);
        if (requiresIntegralText(blocks)) return new DraftView(
                deterministic.title(), deterministic.description(), deterministic.source(), deterministic.sourceLabel(),
                List.of(section("Conteúdo", null, new DraftItem(deterministic.title(), null, DraftItemType.CONTENT, request.content(), null))), new StructureAnalysis("DETERMINISTIC", 0.5, false,
                "Material extenso ou com estrutura irregular mantido integralmente em uma etapa, sem descarte. Revise e subdivida se necessário."));
        JourneyStructureFallbackService.StructureAssessment assessment = assessTextStructure(request.content(), deterministic, blocks);
        DraftView assessed = new DraftView(
                deterministic.title(), deterministic.description(), deterministic.source(), deterministic.sourceLabel(),
                deterministic.sections(), new StructureAnalysis(
                        "DETERMINISTIC", assessment.confidence(), false, assessment.reason()
                )
        );
        return assessed;
    }

    private JourneyStructureFallbackService.StructureAssessment assessTextStructure(
            String content, DraftView draft, List<TextBlock> blocks
    ) {
        String value = content == null ? "" : content.trim();
        if (value.isBlank()) return new JourneyStructureFallbackService.StructureAssessment(1.0, false, "Conteúdo vazio é tratado pela validação de entrada.");
        long headings = blocks.stream().filter(TextBlock::heading).count();
        int items = draft.sections().stream().mapToInt(section -> section.items().size()).sum();
        boolean syntheticGrouping = headings < 2 && items > 6;
        boolean longUnstructured = headings == 0 && value.length() >= 1800 && items >= 4;
        if (syntheticGrouping || longUnstructured) {
            return new JourneyStructureFallbackService.StructureAssessment(
                    headings == 0 ? 0.35 : 0.55, true,
                    "Material sem hierarquia explícita; a Arena aplicou agrupamento determinístico revisável."
            );
        }
        return new JourneyStructureFallbackService.StructureAssessment(
                headings >= 2 ? 0.90 : 0.75, false,
                headings >= 2 ? "Hierarquia textual detectada com confiança." : "Material curto; estrutura determinística suficiente."
        );
    }

    private DraftView fromTextBlocks(PreviewRequest request, NormalizedDocument document, List<TextBlock> blocks) {
        String title = ContentIngestionLimits.suggestedTitle(valueOr(document.title(), blocks.isEmpty() ? "Jornada importada" : valueOr(summarize(blocks.getFirst().text(), 70), "Jornada importada")));
        List<DraftSection> sections = inferSections(blocks);
        return new DraftView(
                title, valueOr(request.description(), "Estrutura sugerida a partir do material fornecido."),
                document.provenance().source(), document.provenance().sourceLabel(), sections
        );
    }

    private static boolean requiresIntegralText(List<TextBlock> blocks) {
        return blocks.size() > 18 || blocks.stream().filter(TextBlock::heading).count() > 6;
    }

    private static boolean hasUnpairedHeading(List<TextBlock> blocks) {
        for (int i = 0; i < blocks.size(); i++) {
            if (blocks.get(i).heading() && (i + 1 == blocks.size() || blocks.get(i + 1).heading())) return true;
        }
        return false;
    }

    private List<DraftSection> inferSections(List<TextBlock> blocks) {
        if (blocks.isEmpty()) return List.of(new DraftSection("Conteúdo", null, List.of()));
        long headingCount = blocks.stream().filter(TextBlock::heading).count();
        if (requiresIntegralText(blocks) || headingCount == 1 || hasUnpairedHeading(blocks)) {
            String full = blocks.stream().map(TextBlock::text).collect(java.util.stream.Collectors.joining("\n\n"));
            return List.of(new DraftSection("Conteúdo", null, List.of(contentItem(full))));
        }
        if (headingCount >= 2) return sectionsFromHeadings(blocks);
        List<DraftItem> items = blocks.stream().filter(block -> !block.heading()).map(block -> contentItem(block.text())).toList();
        if (items.isEmpty()) items = List.of(contentItem(blocks.getFirst().text()));
        if (items.size() <= 6) return List.of(new DraftSection("Conteúdo", null, items));
        List<DraftSection> sections = new ArrayList<>();
        for (int start = 0; start < items.size(); start += 3) {
            int end = Math.min(start + 3, items.size());
            List<DraftItem> slice = List.copyOf(items.subList(start, end));
            sections.add(new DraftSection(inferSectionTitle(slice.getFirst().title(), sections.size() + 1),
                    "Agrupamento sugerido a partir da estrutura do documento.", slice));
        }
        return sections;
    }

    private List<DraftSection> sectionsFromHeadings(List<TextBlock> blocks) {
        List<DraftSection> sections = new ArrayList<>();
        String sectionTitle = "Introdução";
        List<DraftItem> items = new ArrayList<>();
        for (TextBlock block : blocks) {
            if (block.heading()) {
                if (!items.isEmpty()) { sections.add(new DraftSection(sectionTitle, null, List.copyOf(items))); items.clear(); }
                sectionTitle = cleanHeading(block.text());
            } else {
                items.add(contentItem(block.text()));
                if (items.size() >= 4) { sections.add(new DraftSection(sectionTitle, null, List.copyOf(items))); items.clear(); sectionTitle += " · continuação"; }
            }
        }
        if (!items.isEmpty()) sections.add(new DraftSection(sectionTitle, null, List.copyOf(items)));
        return sections.isEmpty() ? List.of(new DraftSection("Conteúdo", null, blocks.stream().map(block -> contentItem(block.text())).toList())) : sections;
    }

    private DraftItem contentItem(String text) {
        String normalized = text.trim();
        String firstLine = normalized.lines().findFirst().orElse(normalized);
        return new DraftItem(valueOr(summarize(firstLine.replaceFirst("^[•▪◦*-]\\s*", ""), 72), "Material de estudo"), summarize(normalized, 180), DraftItemType.CONTENT, normalized, null);
    }

    private String cleanHeading(String heading) {
        String clean = heading
                .replaceFirst("(?iu)^(m[oó]dulo|cap[ií]tulo|unidade|aula|tema|etapa|se[cç][aã]o|parte)\\s+", "")
                .replaceFirst("^[0-9IVXLC.-]+\\s*[—–:-]?\\s*", "")
                .replaceFirst("^\\d+(?:\\.\\d+){0,3}[).:-]?\\s+", "").trim();
        return summarize(clean.isBlank() ? heading : clean, 80);
    }

    private String inferSectionTitle(String firstItemTitle, int index) {
        String title = summarize(firstItemTitle, 54);
        return title.isBlank() ? "Parte " + index : title;
    }

    private record TextBlock(String text, boolean heading) {}

    private DraftView fromNormalizedMarkdown(PreviewRequest request, NormalizedDocument document) {
        List<DraftSection> sections = mapNormalizedMarkdown(document);
        boolean integral = sections.isEmpty() || sections.stream().mapToInt(section -> section.items().size()).sum() > 40;
        if (integral) {
            String body = document.blocks().stream().map(block -> block instanceof NormalizedDocument.Heading h
                    ? "#".repeat(h.level()) + " " + h.text() : block.text())
                    .collect(java.util.stream.Collectors.joining("\n\n"));
            if (request.content() != null && !request.content().isBlank()) {
                body = MarkdownSourceAdapter.flattenNotionToggles(request.content());
            }
            String title = ContentIngestionLimits.suggestedTitle(valueOr(document.title(), "Material de estudo"));
            sections = List.of(new DraftSection("Conteúdo", null,
                    List.of(new DraftItem(title, summarize(body, 180), DraftItemType.CONTENT, body.isBlank() ? null : body, null))));
        }
        return new DraftView(
                ContentIngestionLimits.suggestedTitle(valueOr(document.title(), "Jornada importada")),
                valueOr(request.description(), "Estrutura preservada a partir do Markdown fornecido."),
                document.provenance().source(), document.provenance().sourceLabel(), sections,
                new StructureAnalysis("DETERMINISTIC", integral ? 0.65 : 0.95, false,
                        integral ? "Material sem divisão adequada em até 40 etapas mantido integralmente. Revise ou divida manualmente." : "Hierarquia detectada; revise os módulos e etapas.")
        );
    }

    private List<DraftSection> mapNormalizedMarkdown(NormalizedDocument document) {
        List<DraftSection> result = new ArrayList<>();
        String sectionTitle = null;
        StringBuilder sectionIntro = new StringBuilder();
        List<DraftItem> items = new ArrayList<>();
        String contentTitle = null;
        StringBuilder contentBody = new StringBuilder();
        // Notion materials often keep numbered H3 subtopics inside an "Etapa".
        // If the document explicitly identifies stages, only "Etapa NN" starts
        // a new item; all other H3 headings belong to the current stage body.
        boolean numberedStages = document.blocks().stream().anyMatch(block ->
                block instanceof NormalizedDocument.Heading h && h.level() == 3
                        && h.text().matches("(?iu)^Etapa\\s+\\d{1,3}\\b.*"));
        for (NormalizedDocument.Block block : document.blocks()) {
            if (block instanceof NormalizedDocument.Heading heading && (heading.level() == 1 || heading.level() == 2)) {
                if (contentTitle != null) { items.add(markdownItem(contentTitle, contentBody)); contentTitle = null; contentBody.setLength(0); }
                if (sectionTitle != null) addMarkdownSection(result, sectionTitle, sectionIntro, items);
                else if (!sectionIntro.isEmpty()) {
                    // Preserve the document preface instead of discarding it.
                    addMarkdownSection(result, "Apresentação", sectionIntro, List.of());
                }
                sectionTitle = heading.text(); sectionIntro.setLength(0); items = new ArrayList<>();
            } else if (block instanceof NormalizedDocument.Heading heading && heading.level() == 3
                    && !(numberedStages && contentTitle != null
                            && !heading.text().matches("(?iu)^Etapa\\s+\\d{1,3}\\b.*"))) {
                if (sectionTitle == null) sectionTitle = "Conteúdo";
                if (contentTitle != null) items.add(markdownItem(contentTitle, contentBody));
                contentTitle = heading.text(); contentBody.setLength(0);
            } else {
                String value = block instanceof NormalizedDocument.Heading h
                        ? "#".repeat(h.level()) + " " + h.text()
                        : block.text();
                if (contentTitle != null) appendBlock(contentBody, value); else appendBlock(sectionIntro, value);
            }
        }
        if (contentTitle != null) items.add(markdownItem(contentTitle, contentBody));
        if (sectionTitle != null) addMarkdownSection(result, sectionTitle, sectionIntro, items);
        return result;
    }

    private void addMarkdownSection(List<DraftSection> result, String title, StringBuilder introBuilder, List<DraftItem> items) {
        String intro = introBuilder.toString().trim();
        if (!ContentIngestionLimits.suggestedTitle(title).equals(title)) intro = "## " + title + (intro.isEmpty() ? "" : "\n\n" + intro);
        List<DraftItem> sectionItems = new ArrayList<>(items);
        if (sectionItems.isEmpty()) {
            sectionItems.add(markdownItem(title, new StringBuilder(intro)));
            intro = "";
        } else if (!sectionItems.isEmpty() && !intro.isEmpty()) {
            // The module introduction is part of the original source, not just
            // a 180-character summary. Keep it in the first content body.
            DraftItem first = sectionItems.getFirst();
            String body = "#### Orientações do módulo\n\n" + intro
                    + (first.body() == null ? "" : "\n\n" + first.body());
            sectionItems.set(0, new DraftItem(first.title(), first.description(), first.type(), body, first.sourceUrl()));
        }
        if (!sectionItems.isEmpty()) result.add(new DraftSection(ContentIngestionLimits.suggestedTitle(title), intro.isEmpty() ? null : summarize(intro, 180), List.copyOf(sectionItems)));
    }

    private DraftItem markdownItem(String title, StringBuilder bodyBuilder) {
        String body = bodyBuilder.toString().trim();
        String safeTitle = ContentIngestionLimits.suggestedTitle(valueOr(title, "Material de estudo"));
        if (!safeTitle.equals(title)) body = "## " + title + (body.isEmpty() ? "" : "\n\n" + body);
        return new DraftItem(safeTitle, body.isEmpty() ? null : summarize(body, 180), DraftItemType.CONTENT, body.isEmpty() ? null : body, null);
    }

    private void appendBlock(StringBuilder target, String value) {
        if (!target.isEmpty()) target.append("\n\n");
        target.append(value);
    }

    private DraftView fromNormalizedNotion(PreviewRequest request, NormalizedDocument document) {
        if (!document.blocks().isEmpty()) {
            DraftView mapped = fromNormalizedMarkdown(request, document);
            List<DraftSection> sections = mapped.sections().stream().map(section -> new DraftSection(
                    section.title(), section.description(), section.items().stream()
                        .map(item -> new DraftItem(item.title(), item.description(), item.type(), item.body(), document.provenance().sourceUrl()))
                        .toList())).toList();
            return new DraftView(
                    mapped.title(), valueOr(request.description(), "Snapshot importado de uma página do Notion."),
                    ContentIngestionSource.NOTION, document.provenance().sourceLabel(), sections,
                    mapped.structureAnalysis()
            );
        }
        String sourceUrl = document.provenance().sourceUrl();
        String title = ContentIngestionLimits.suggestedTitle(valueOr(document.title(), "Conteúdo do Notion"));
        return new DraftView(
                title,
                valueOr(request.description(), "Página vinculada. A leitura automática do conteúdo depende de uma integração autorizada."),
                ContentIngestionSource.NOTION,
                document.provenance().sourceLabel(),
                List.of(section("Material do Notion", null,
                        new DraftItem(title, null, DraftItemType.EXTERNAL_RESOURCE, null, sourceUrl)))
        );
    }

    private DraftView fromLink(PreviewRequest request) {
        String sourceUrl = clean(request.sourceUrl());
        if (sourceUrl == null) throw new IllegalArgumentException("Informe o link do material.");
        validateHttpUrl(sourceUrl);
        String title = ContentIngestionLimits.suggestedTitle(valueOr(request.title(), "Recurso externo"));
        return new DraftView(
                title,
                valueOr(
                        request.description(),
                        "Link preservado como referência externa."
                ),
                request.source(),
                valueOr(request.sourceLabel(), sourceUrl),
                List.of(section(
                        "Material externo",
                        null,
                        new DraftItem(title, null, DraftItemType.EXTERNAL_RESOURCE, null, sourceUrl)
                ))
        );
    }
    private void validateHttpUrl(String value) {
        try {
            URI uri = URI.create(value);
            String scheme = uri.getScheme();
            if (scheme == null
                    || !(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))
                    || uri.getHost() == null) {
                throw new IllegalArgumentException("Use uma URL HTTP ou HTTPS válida.");
            }
        } catch (IllegalArgumentException error) {
            throw new IllegalArgumentException("Use uma URL HTTP ou HTTPS válida.", error);
        }
    }

    private String requireContent(PreviewRequest request) {
        String content = clean(request.content());
        if (content == null) throw new IllegalArgumentException("Forneça o conteúdo a ser analisado.");
        ContentIngestionLimits.requireWithinAnalysisLimit(content);
        return content;
    }

    private static DraftSection section(
            String title,
            String description,
            DraftItem... items
    ) {
        return new DraftSection(title, description, List.of(items));
    }

    private static DraftItem item(String title, DraftItemType type) {
        return new DraftItem(title, null, type, null, null);
    }

    private static String summarize(String value, int max) {
        String text = value == null ? "" : value
                .replaceAll("(?s)```.*?```", " ")
                // Table rows and horizontal rules never read as prose.
                .replaceAll("(?m)^\\s*\\|.*\\|\\s*$", " ")
                .replaceAll("(?m)^\\s*[-*_]{3,}\\s*$", " ")
                .replaceAll("(?m)^#{1,6}\\s+", "")
                .replaceAll("(?m)^\\s*>\\s?", "")
                .replaceAll("(?m)^\\s*[-*+]\\s+", "")
                .replaceAll("!\\[[^]]*]\\([^)]*\\)", " ")
                .replaceAll("\\[([^]]+)]\\([^)]*\\)", "$1")
                .replaceAll("[`*_~]", "")
                .replaceAll("\\s+", " ")
                .trim();
        if (text.length() <= max) return text;
        return text.substring(0, Math.max(1, max - 1)).trim() + "…";
    }

    private static String valueOr(String value, String fallback) {
        String clean = clean(value);
        return clean == null ? fallback : clean;
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
    public record Capabilities(
            boolean aiConfigured,
            List<String> templates,
            List<String> directTextSources,
            List<String> supportedFileExtensions,
            boolean externalUrlSupported,
            boolean notionLinkSupported
    ) {}

    public record PreviewRequest(
            UUID classroomId,
            ContentIngestionSource source,
            String title,
            String description,
            String templateKey,
            String content,
            String sourceUrl,
            String sourceLabel,
            UUID libraryResourceId,
            LibraryOrganization organization,
            ImportOrganization importOrganization
    ) {
        public PreviewRequest(UUID classroomId, ContentIngestionSource source, String title, String description,
                              String templateKey, String content, String sourceUrl, String sourceLabel,
                              UUID libraryResourceId, LibraryOrganization organization) {
            this(classroomId, source, title, description, templateKey, content, sourceUrl, sourceLabel,
                    libraryResourceId, organization, null);
        }

        public PreviewRequest(UUID classroomId, ContentIngestionSource source, String title, String description,
                              String templateKey, String content, String sourceUrl, String sourceLabel) {
            this(classroomId, source, title, description, templateKey, content, sourceUrl, sourceLabel, null, null, null);
        }
    }

    /** How a Library material becomes a Journey (v0.13.1, docs/v0.13.1/LIBRARY_TO_JOURNEY_SPEC.md). */
    public enum ImportOrganization { WHOLE, AUTO, CUSTOM, AI_ASSISTED }

    public enum LibraryOrganization {
        /** One stage linked to the material itself (snapshot of the current revision). */
        WHOLE,
        /** Modules and stages suggested by the material's H2/H3 headings. */
        STRUCTURED
    }

    /**
     * Library material and revision a draft was prepared from. Only an identifier: the backend
     * resolves the material again at materialization and refuses a revision that changed.
     */
    public record LibraryOrigin(UUID resourceId, int revision, String title) {}

    public record DraftView(
            String title,
            String description,
            ContentIngestionSource source,
            String sourceLabel,
            List<DraftSection> sections,
            StructureAnalysis structureAnalysis,
            LibraryOrigin origin,
            String originalContent
    ) {
        public DraftView(String title, String description, ContentIngestionSource source, String sourceLabel,
                         List<DraftSection> sections, StructureAnalysis structureAnalysis, LibraryOrigin origin) {
            this(title, description, source, sourceLabel, sections, structureAnalysis, origin, null);
        }

        public DraftView(String title, String description, ContentIngestionSource source, String sourceLabel, List<DraftSection> sections) {
            this(title, description, source, sourceLabel, sections, null, null, null);
        }

        public DraftView(String title, String description, ContentIngestionSource source, String sourceLabel,
                         List<DraftSection> sections, StructureAnalysis structureAnalysis) {
            this(title, description, source, sourceLabel, sections, structureAnalysis, null, null);
        }
    }

    public record StructureAnalysis(
            String mode,
            double confidence,
            boolean aiUsed,
            String message
    ) {}

    public record DraftSection(
            String title,
            String description,
            List<DraftItem> items
    ) {}

    /**
     * {@code libraryResourceId} marks an item that is the Library material itself (WHOLE mode):
     * its content always comes from the backend snapshot, never from the submitted body.
     */
    public record DraftItem(
            String title,
            String description,
            DraftItemType type,
            String body,
            String sourceUrl,
            UUID libraryResourceId
    ) {
        public DraftItem(String title, String description, DraftItemType type, String body, String sourceUrl) {
            this(title, description, type, body, sourceUrl, null);
        }
    }
}
