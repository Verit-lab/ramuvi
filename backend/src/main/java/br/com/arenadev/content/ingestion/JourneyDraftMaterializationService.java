package br.com.arenadev.content.ingestion;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.content.*;
import br.com.arenadev.journey.*;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;
import java.util.List;

@Service
public class JourneyDraftMaterializationService {
    private final ClassroomRepository classrooms;
    private final LearningResourceRepository resources;
    private final JourneyRepository journeys;
    private final JourneyService journeyService;
    private final LearningResourceService resourceService;
    private final br.com.arenadev.content.interactive.LibraryInteractiveCompositionService composition;

    public JourneyDraftMaterializationService(
            ClassroomRepository classrooms,
            LearningResourceRepository resources,
            JourneyRepository journeys,
            JourneyService journeyService,
            LearningResourceService resourceService,
            br.com.arenadev.content.interactive.LibraryInteractiveCompositionService composition
    ) {
        this.classrooms = classrooms;
        this.resources = resources;
        this.journeys = journeys;
        this.journeyService = journeyService;
        this.resourceService = resourceService;
        this.composition = composition;
    }

    /** Prefix of the provenance reference of content derived from a Library material (v0.13.1). */
    public static final String LIBRARY_REFERENCE_PREFIX = "ramuvi-library:";

    public static String libraryReference(UUID resourceId, int revision) {
        return LIBRARY_REFERENCE_PREFIX + resourceId + "#r" + revision;
    }

    @Transactional
    public JourneyService.JourneyView materialize(MaterializeRequest request) {
        if (request == null || request.classroomId() == null || request.draft() == null) {
            throw new IllegalArgumentException("Turma e rascunho são obrigatórios.");
        }
        Classroom classroom = classrooms.findById(request.classroomId())
                .orElseThrow(() -> new ResourceNotFoundException("Turma não encontrada."));
        ContentIngestionService.DraftView draft = request.draft();
        if (draft.title() == null || draft.title().isBlank()) {
            throw new IllegalArgumentException("O rascunho precisa de título.");
        }

        ContentIngestionLimits.requireValidTitle(draft.title(), "Título da Jornada");
        for (var section : draft.sections()) {
            ContentIngestionLimits.requireValidTitle(section.title(), "Título do módulo");
            for (var item : section.items()) {
                if (item != null) ContentIngestionLimits.requireValidTitle(item.title(), "Título da etapa");
            }
        }
        LearningResource library = requireLibraryOrigin(draft);
        boolean hybrid = library != null && composition.hasBindings(library.getId());
        var pins=hybrid?composition.bindings(library.getId()):List.<br.com.arenadev.content.interactive.LibraryInteractiveCompositionService.Binding>of();
        boolean whole=hybrid && draft.sections().size()==1 && draft.sections().getFirst().items().size()==1
                && library.getId().equals(draft.sections().getFirst().items().getFirst().libraryResourceId());
        if(hybrid && !whole){
            var items=draft.sections().stream().flatMap(section->section.items().stream()).toList();
            if(items.stream().anyMatch(item->item==null || item.libraryResourceId()!=null || item.title()==null || item.title().isBlank()))
                throw new IllegalArgumentException("Divisão híbrida inválida.");
            var slots=items.stream().flatMap(item->InteractiveSlots.extract(item.body()).stream()).toList();
            if(!slots.equals(pins.stream().map(b->b.slot()).toList()))
                throw new IllegalArgumentException("Preserve todas as posições interativas da origem, na mesma ordem.");
        }

        Journey journey = new Journey(classroom, draft.title().trim());
        journey.update(draft.title().trim(), clean(draft.description()));
        int globalPosition = 0;
        for (int sectionPosition = 0; sectionPosition < draft.sections().size(); sectionPosition++) {
            ContentIngestionService.DraftSection draftSection = draft.sections().get(sectionPosition);
            JourneySection section = new JourneySection(
                    valueOr(draftSection.title(), "Módulo " + (sectionPosition + 1)),
                    clean(draftSection.description()),
                    sectionPosition
            );
            journey.addSection(section);

            for (ContentIngestionService.DraftItem draftItem : draftSection.items()) {
                if (draftItem == null || draftItem.title() == null || draftItem.title().isBlank()) continue;

                LearningResource resource = draftItem.libraryResourceId() != null
                        ? linkedLibraryResource(library, draftItem)
                        : createResourceIfNeeded(classroom, draft, draftItem, library);
                JourneyStage stage = new JourneyStage(draftItem.title().trim(), globalPosition);
                JourneyUnlockRule unlock = globalPosition == 0
                        ? JourneyUnlockRule.IMMEDIATE
                        : JourneyUnlockRule.PREVIOUS_STAGE_COMPLETED;
                stage.updateConfiguration(
                        draftItem.title().trim(),
                        clean(draftItem.description()),
                        globalPosition,
                        null,
                        unlock,
                        JourneyCompletionRule.MANUAL,
                        section,
                        JourneyItemType.CONTENT
                );
                if (resource != null) {
                    stage.materializeResource(resource);
                }
                journey.addStage(stage);
                globalPosition++;
            }
        }

        if (journey.getStages().isEmpty()) {
            throw new IllegalArgumentException("O rascunho precisa ter ao menos um item.");
        }

        Journey saved = journeys.saveAndFlush(journey);
        if (whole) composition.inheritIntoDraft(saved.getStages().getFirst());
        else if(hybrid) for(var stage:saved.getStages()) {
            var slots=InteractiveSlots.extract(stage.effectiveBody());
            composition.inheritStructured(stage,pins.stream().filter(pin->slots.contains(pin.slot())).toList());
        }
        return journeyService.get(saved.getId());
    }

    /**
     * v0.13.1: a draft prepared from the Library names its material and revision. The backend
     * resolves the material again; a revision that changed since the preview is refused, so the
     * teacher never publishes a structure built from content that is no longer current.
     */
    private LearningResource requireLibraryOrigin(ContentIngestionService.DraftView draft) {
        boolean linksLibrary = draft.sections().stream()
                .flatMap(section -> section.items().stream())
                .anyMatch(item -> item != null && item.libraryResourceId() != null);
        if (draft.source() != ContentIngestionSource.LIBRARY) {
            if (linksLibrary) throw new IllegalArgumentException("Somente rascunhos da Biblioteca podem vincular materiais.");
            return null;
        }
        ContentIngestionService.LibraryOrigin origin = draft.origin();
        if (origin == null || origin.resourceId() == null) {
            throw new IllegalArgumentException("Origem da Biblioteca ausente no rascunho.");
        }
        LearningResource library = resources.findByIdForShare(origin.resourceId())
                .filter(LearningResource::isLibraryVisible)
                .orElseThrow(() -> new ResourceNotFoundException("Material da Biblioteca não encontrado."));
        if (library.getRevision() != origin.revision()) {
            throw new IllegalStateException("O material da Biblioteca mudou depois da prévia (revisão "
                    + origin.revision() + " → " + library.getRevision() + "). Gere a prévia novamente.");
        }
        return library;
    }

    /** WHOLE mode: the stage is the Library material itself; content comes from the snapshot, not the client. */
    private LearningResource linkedLibraryResource(LearningResource library, ContentIngestionService.DraftItem item) {
        if (library == null || !library.getId().equals(item.libraryResourceId())) {
            throw new IllegalArgumentException("O rascunho vincula um material diferente da sua origem.");
        }
        return library;
    }

    private LearningResource createResourceIfNeeded(
            Classroom classroom,
            ContentIngestionService.DraftView draft,
            ContentIngestionService.DraftItem item,
            LearningResource library
    ) {
        String body = clean(item.body());
        String sourceUrl = clean(item.sourceUrl());

        LearningResourceFormat format = sourceUrl != null && body == null
                ? LearningResourceFormat.LINK
                : draft.source() == ContentIngestionSource.TEXT || draft.source() == ContentIngestionSource.FILE
                    ? LearningResourceFormat.PLAIN_TEXT
                    : LearningResourceFormat.MARKDOWN;
        LearningResourceSourceType sourceType = library != null ? library.getSourceType() : mapSourceType(draft.source());
        LearningResource resource = resourceService.createMaterialized(
                classroom, item.title().trim(), clean(item.description()), body, format, sourceType,
                sourceUrl, clean(draft.sourceLabel()));
        if (library != null) {
            // STRUCTURED mode: a classroom copy of one part of the material; origin and revision
            // stay traceable (Library usage panel) and protections/metadata are inherited.
            // source_* columns describe the ORIGIN at snapshot time, as in every import path: the
            // reference names material and revision, source_content_sha256 is that revision's
            // canonical hash. The copy's own body hash is content_sha256 (canonicalizer).
            resource.recordProvenance(libraryReference(library.getId(), library.getRevision()), Instant.now(),
                    library.getContentSha256());
            resource.updateSemanticMetadata(library.getSubject(), library.getTags().stream().toList(), library.getLanguage());
            resource.changeCopyProtection(library.isCopyProtected());
        } else {
            resource.recordProvenance(
                    provenanceReference(draft, item),
                    Instant.now(),
                    sha256(snapshotPayload(item, body, sourceUrl))
            );
        }
        return resource;
    }

    private String provenanceReference(
            ContentIngestionService.DraftView draft,
            ContentIngestionService.DraftItem item
    ) {
        String itemUrl = clean(item.sourceUrl());
        if (itemUrl != null) return itemUrl;
        return clean(draft.sourceLabel());
    }

    private String snapshotPayload(ContentIngestionService.DraftItem item, String body, String sourceUrl) {
        return item.title().trim() + "\n" + valueOr(item.description(), "") + "\n"
                + valueOr(body, "") + "\n" + valueOr(sourceUrl, "");
    }

    private String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 indisponível no runtime.", exception);
        }
    }

    private LearningResourceSourceType mapSourceType(ContentIngestionSource source) {
        if (source == null) return LearningResourceSourceType.MANUAL;
        return switch (source) {
            case AI -> LearningResourceSourceType.AI;
            case TEMPLATE -> LearningResourceSourceType.TEMPLATE;
            case TEXT -> LearningResourceSourceType.TEXT;
            case MARKDOWN -> LearningResourceSourceType.MARKDOWN;
            case FILE -> LearningResourceSourceType.FILE;
            case URL -> LearningResourceSourceType.URL;
            case NOTION -> LearningResourceSourceType.NOTION;
            case LIBRARY -> LearningResourceSourceType.MANUAL;
        };
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String valueOr(String value, String fallback) {
        String cleaned = clean(value);
        return cleaned == null ? fallback : cleaned;
    }

    public record MaterializeRequest(
            UUID classroomId,
            ContentIngestionService.DraftView draft
    ) {}
}
