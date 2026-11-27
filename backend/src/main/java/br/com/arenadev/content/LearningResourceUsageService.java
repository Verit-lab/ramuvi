package br.com.arenadev.content;

import br.com.arenadev.content.ingestion.JourneyDraftMaterializationService;

import br.com.arenadev.journey.Journey;
import br.com.arenadev.journey.JourneyRepository;
import br.com.arenadev.journey.JourneyStage;
import br.com.arenadev.journey.JourneyStatus;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class LearningResourceUsageService {
    private final LearningResourceRepository resources;
    private final JourneyRepository journeys;
    private final br.com.arenadev.journey.JourneyInteractiveCompositionService composition;

    public LearningResourceUsageService(
            LearningResourceRepository resources,
            JourneyRepository journeys,
            br.com.arenadev.journey.JourneyInteractiveCompositionService composition
    ) {
        this.resources = resources;
        this.journeys = journeys;
        this.composition = composition;
    }

    @Transactional(readOnly = true)
    public ResourceUsageView usage(UUID resourceId) {
        LearningResource resource = resources.findById(resourceId)
                .orElseThrow(() -> new ResourceNotFoundException("Conteúdo não encontrado."));

        List<JourneyUsage> usages = new ArrayList<>();
        for (Journey journey : journeys.findByLearningResourceId(resourceId)) {
            for (JourneyStage stage : journey.getStages()) {
                if (stage.getLearningResource() == null
                        || !stage.getLearningResource().getId().equals(resourceId)) {
                    continue;
                }
                Integer snapshotRevision = stage.getResourceSnapshotRevision();
                boolean updateAvailable = snapshotRevision != null
                        && resource.getRevision() > snapshotRevision;
                usages.add(new JourneyUsage(
                        journey.getId(),
                        journey.getTitle(),
                        journey.getStatus(),
                        journey.getClassroom().getId(),
                        journey.getClassroom().getName(),
                        stage.getId(),
                        stage.getTitle(),
                        snapshotRevision,
                        resource.getRevision(),
                        updateAvailable,
                        (updateAvailable || stage.differsFromCurrentSource()) && journey.getStatus() != JourneyStatus.ARCHIVED
                                && !composition.hasStageBindings(stage.getId())
                                && !(resource.getFormat()==LearningResourceFormat.MARKDOWN && resource.getBody()!=null && resource.getBody().contains(InteractiveSlots.FENCE)),
                        UsageKind.LINKED, stage.differsFromCurrentSource()
                ));
            }
        }

        // v0.13.1: stages created by structuring this material are classroom copies of its parts.
        // They show origin and revision, but refreshing them means recreating the structure, so a
        // newer Library revision is reported without an in-place refresh.
        String prefix = JourneyDraftMaterializationService.LIBRARY_REFERENCE_PREFIX + resourceId + "#r";
        for (LearningResource derived : resources.findBySourceReferenceStartingWith(prefix)) {
            Integer derivedRevision = parseRevision(derived.getSourceReference().substring(prefix.length()));
            for (Journey journey : journeys.findByLearningResourceId(derived.getId())) {
                for (JourneyStage stage : journey.getStages()) {
                    if (stage.getLearningResource() == null || !stage.getLearningResource().getId().equals(derived.getId())) continue;
                    usages.add(new JourneyUsage(
                            journey.getId(), journey.getTitle(), journey.getStatus(),
                            journey.getClassroom().getId(), journey.getClassroom().getName(),
                            stage.getId(), stage.getTitle(), derivedRevision, resource.getRevision(),
                            derivedRevision != null && resource.getRevision() > derivedRevision,
                            false, UsageKind.STRUCTURED, false));
                }
            }
        }

        return new ResourceUsageView(resource.getId(), resource.getRevision(), List.copyOf(usages));
    }

    public record ResourceUsageView(
            UUID resourceId,
            int currentRevision,
            List<JourneyUsage> journeys
    ) {}

    public record JourneyUsage(
            UUID journeyId,
            String journeyTitle,
            JourneyStatus journeyStatus,
            UUID classroomId,
            String classroomName,
            UUID stageId,
            String stageTitle,
            Integer snapshotRevision,
            int currentRevision,
            boolean updateAvailable,
            boolean refreshAllowed,
            UsageKind kind,
            boolean differsFromCurrentSource
    ) {}

    /** LINKED: the stage snapshots the material itself. STRUCTURED: a stage built from one of its parts. */
    public enum UsageKind { LINKED, STRUCTURED }

    private static Integer parseRevision(String value) {
        return value.matches("\\d{1,9}") ? Integer.valueOf(value) : null;
    }
}
