package br.com.arenadev.journey;

import br.com.arenadev.activity.Activity;
import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.content.LearningResource;
import br.com.arenadev.content.ContentCanonicalizer;
import br.com.arenadev.content.InteractiveSlots;
import br.com.arenadev.content.LearningResourceFormat;
import br.com.arenadev.content.ingestion.ContentIngestionLimits;
import br.com.arenadev.content.LearningResourceRepository;
import br.com.arenadev.shared.ResourceNotFoundException;
import br.com.arenadev.submission.ActivitySubmissionRepository;
import br.com.arenadev.submission.ActivitySubmissionStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class JourneyService {
    private final JourneyRepository journeyRepository;
    private final ClassroomRepository classroomRepository;
    private final ActivityRepository activityRepository;
    private final LearningResourceRepository learningResourceRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final JourneyStageProgressRepository progressRepository;
    private final ActivitySubmissionRepository submissionRepository;
    private final ContentCanonicalizer canonicalizer;
    private final br.com.arenadev.content.interactive.LibraryInteractiveCompositionService libraryComposition;
    private final JourneyInteractiveCompositionService composition;

    public JourneyService(
            JourneyRepository journeyRepository,
            ClassroomRepository classroomRepository,
            ActivityRepository activityRepository,
            LearningResourceRepository learningResourceRepository,
            EnrollmentRepository enrollmentRepository,
            JourneyStageProgressRepository progressRepository,
            ActivitySubmissionRepository submissionRepository,
            ContentCanonicalizer canonicalizer,
            JourneyInteractiveCompositionService composition,
            br.com.arenadev.content.interactive.LibraryInteractiveCompositionService libraryComposition
    ) {
        this.journeyRepository = journeyRepository;
        this.classroomRepository = classroomRepository;
        this.activityRepository = activityRepository;
        this.learningResourceRepository = learningResourceRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.progressRepository = progressRepository;
        this.submissionRepository = submissionRepository;
        this.canonicalizer = canonicalizer;
        this.composition = composition;
        this.libraryComposition = libraryComposition;
    }

    @Transactional(readOnly = true)
    public List<JourneyView> list(UUID classroomId) {
        requireClassroom(classroomId);
        return journeyRepository.findByClassroomIdOrderByUpdatedAtDesc(classroomId).stream().map(this::toView).toList();
    }

    @Transactional(readOnly = true)
    public JourneyView get(UUID id) { return toView(requireJourney(id)); }

    @Transactional
    public JourneyView create(JourneyInput input) {
        validateInput(input);
        Classroom classroom = requireClassroom(input.classroomId());
        Journey journey = new Journey(classroom, input.title().trim());
        journey.update(input.title().trim(), clean(input.description()));
        journey.changeCopyProtection(Boolean.TRUE.equals(input.copyProtected()));
        journey.changeOfflineAllowed(input.offlineAllowed() == null || input.offlineAllowed());
        applyStages(journey, input.stages());
        return toView(journeyRepository.save(journey));
    }

    @Transactional
    public JourneyView update(UUID id, JourneyInput input) {
        validateInput(input);
        Journey journey = lockJourney(id);
        if (!journey.getClassroom().getId().equals(input.classroomId())) {
            throw new IllegalArgumentException("A jornada não pode ser movida para outra turma.");
        }
        if (input.stages() != null) requireSafeStructure(journey, input.stages());
        journey.update(input.title().trim(), clean(input.description()));
        // A setting, not structure: it can change after publishing.
        if (input.copyProtected() != null) journey.changeCopyProtection(input.copyProtected());
        if (input.offlineAllowed() != null) journey.changeOfflineAllowed(input.offlineAllowed());
        if (journey.getStatus() == JourneyStatus.DRAFT) {
            // Updating only a policy must never erase draft contents.
            if (input.stages() != null) applyStages(journey, input.stages());
        } else if (journey.getStatus() == JourneyStatus.PUBLISHED) {
            // Published Journeys stay editable; only study already started is protected.
            if (input.stages() != null) {
                if (input.stages().isEmpty()) {
                    throw new IllegalStateException("Uma jornada publicada precisa manter ao menos uma etapa.");
                }
                requireNoStudyOnRemovedStages(journey, input.stages());
                applyStages(journey, input.stages());
            }
        } else if (input.stages() != null && !sameStageShape(journey, input.stages())) {
            throw new IllegalStateException("Jornada arquivada não pode ser alterada. Crie uma nova jornada.");
        }
        if (journey.getReleasedChapterCount() != null
                && journey.getReleasedChapterCount() > journey.getChapterCount()) {
            throw new IllegalStateException("Reduza primeiro o limite de capítulos liberados.");
        }
        return toView(journey);
    }

    /** A teacher can release the first N chapters (Journey sections) of a published Journey without editing its structure. */
    @Transactional
    public JourneyView changeRelease(UUID id, Integer releasedChapterCount) {
        Journey journey = lockJourney(id);
        if (journey.getStatus() != JourneyStatus.PUBLISHED) {
            throw new IllegalStateException("A liberação de conteúdos exige uma jornada publicada.");
        }
        journey.changeReleasedChapterCount(releasedChapterCount);
        return toView(journey);
    }

    @Transactional
    public JourneyView publish(UUID id) {
        Journey journey = lockJourney(id);
        validatePublishable(journey);
        composition.requirePublishable(journey);
        journey.publish();
        // Execute the database compatibility guard while the publication transaction is active.
        journeyRepository.saveAndFlush(journey);
        return toView(journey);
    }

    @Transactional
    public JourneyView archive(UUID id) {
        Journey journey = lockJourney(id);
        journey.archive();
        return toView(journey);
    }

    @Transactional
    public JourneyView refreshStageResource(UUID journeyId, UUID stageId) {
        return refreshStageResource(journeyId, stageId, null);
    }

    @Transactional
    public JourneyView refreshStageResource(UUID journeyId, UUID stageId, RefreshInput input) {
        Journey journey = lockJourney(journeyId);
        requireEditable(journey);
        JourneyStage stage = requireStage(journey, stageId);
        requireUnboundStage(stage);
        LearningResource resource = learningResourceRepository.findByIdForShare(requireStageResource(stage).getId())
                .orElseThrow(() -> new ResourceNotFoundException("Recurso de aprendizagem não encontrado."));
        if (libraryComposition.hasBindings(resource.getId()))
            throw new IllegalStateException("Atualização de material híbrido exige preservar os vínculos. Adicione uma nova etapa em rascunho.");
        if (!resource.isLibraryVisible() && resource.getArchivedAt() != null)
            throw new IllegalStateException("Restaure o material na Biblioteca antes de atualizar o snapshot.");
        if (input != null && input.expectedRevision() != null && input.expectedRevision() != resource.getRevision())
            throw new IllegalStateException("O material mudou. Consulte novamente a revisão disponível.");
        // Without historical source bodies, a difference may be either a newer source or a local edit.
        // Always require explicit replacement when the UI has presented a differing local snapshot.
        if (stage.differsFromCurrentSource() && (input == null || !Boolean.TRUE.equals(input.confirmReplacement()))) {
            throw new IllegalStateException("Confirme a substituição do texto local pela revisão atual da Biblioteca.");
        }
        if (journey.getStatus() == JourneyStatus.PUBLISHED && resource.getFormat() == LearningResourceFormat.MARKDOWN
                && !InteractiveSlots.extract(resource.getBody()).isEmpty())
            throw new IllegalStateException("O material contém posições interativas. Use uma composição compatível.");
        stage.materializeResource(resource);
        journey.update(journey.getTitle(), journey.getDescription());
        return toView(journey);
    }

    public record RefreshInput(Integer expectedRevision, Boolean confirmReplacement) {}

    /** The editor always opens the effective stage snapshot, not the current source. */
    @Transactional(readOnly = true)
    public StageContentView stageContent(UUID journeyId, UUID stageId) {
        Journey journey = requireJourney(journeyId);
        JourneyStage stage = requireStage(journey, stageId);
        LearningResource resource = requireStageResource(stage);
        return new StageContentView(stageId, stage.getTitle(), stage.effectiveBody(), stage.effectiveFormat(),
                resource.isLibraryVisible(), journey.getStatus() == JourneyStatus.ARCHIVED || composition.hasStageBindings(stageId),
                journey.getUpdatedAt(), stage.differsFromCurrentSource());
    }

    @Transactional
    public JourneyView updateStageContent(UUID journeyId, UUID stageId, StageContentInput input) {
        Journey journey = lockJourney(journeyId);
        requireEditable(journey);
        if (input != null && input.expectedUpdatedAt() != null && !input.expectedUpdatedAt().equals(journey.getUpdatedAt()))
            throw new IllegalStateException("A Jornada mudou. Reabra o texto antes de salvar.");
        JourneyStage stage = requireStage(journey, stageId);
        if (editLocalText(stage, input == null ? null : input.body())) journey.update(journey.getTitle(), journey.getDescription());
        return toView(journey);
    }

    private boolean editLocalText(JourneyStage stage, String body) {
        requireUnboundStage(stage);
        LearningResource source = requireStageResource(stage);
        if (body == null || body.isBlank()) throw new IllegalArgumentException("O conteúdo não pode ficar vazio.");
        ContentIngestionLimits.requireWithinAnalysisLimit(body);
        var canonical = canonicalizer.canonicalize(stage.getTitle(), body, LearningResourceFormat.valueOf(stage.effectiveFormat()),
                stage.getResourceSnapshotFormat() != null ? stage.getResourceSnapshotSourceUrl() : source.getSourceUrl(),
                source.getSubject(), source.getTags(), source.getLanguage());
        if (canonical.body() == null) throw new IllegalArgumentException("O conteúdo não pode ficar vazio.");
        if (canonical.format() == LearningResourceFormat.MARKDOWN && !InteractiveSlots.extract(canonical.body()).isEmpty())
            throw new IllegalStateException("Use o editor de composição para associar posições interativas.");
        if (Objects.equals(stage.effectiveBody(), canonical.body())) return false;
        stage.editLocalBody(canonical.body());
        return true;
    }

    private void requireEditable(Journey journey) {
        if (journey.getStatus() == JourneyStatus.ARCHIVED)
            throw new IllegalStateException("Jornada arquivada não pode ser alterada. Crie uma nova jornada.");
    }

    private void requireUnboundStage(JourneyStage stage) {
        if (composition.hasStageBindings(stage.getId()))
            throw new IllegalStateException("Esta etapa contém simuladores. Edite pelo editor de composição; revisões publicadas permanecem protegidas.");
    }

    /** Consolidated Markdown of effective stage snapshots, preserving identity and progress. */
    @Transactional(readOnly = true)
    public MarkdownView markdown(UUID journeyId) {
        Journey journey = requireJourney(journeyId);
        List<JourneyMarkdown.Part> parts = new ArrayList<>();
        List<String> modules = new ArrayList<>();
        for (JourneyStage stage : journey.getStages()) {
            requireStageResource(stage);
            if (!"MARKDOWN".equals(stage.effectiveFormat()))
                throw new IllegalStateException("O editor consolidado aceita apenas conteúdos Markdown. Edite os demais conteúdos individualmente.");
            parts.add(new JourneyMarkdown.Part(stage.getTitle(), stage.effectiveBody()));
            modules.add(stage.getSection() == null ? "Jornada principal" : stage.getSection().getTitle());
        }
        return new MarkdownView(JourneyMarkdown.render(journey.getTitle(), journey.getDescription(), parts, modules), journey.getUpdatedAt());
    }

    @Transactional
    public JourneyView updateMarkdown(UUID journeyId, MarkdownInput input) {
        Journey journey = lockJourney(journeyId);
        requireEditable(journey);
        if (input == null || input.expectedUpdatedAt() == null || !input.expectedUpdatedAt().equals(journey.getUpdatedAt()))
            throw new IllegalStateException("A jornada foi modificada. Reabra o Markdown para evitar sobrescrever alterações de outra edição.");
        List<JourneyStage> stages = journey.getStages();
        List<JourneyMarkdown.Part> parts = JourneyMarkdown.parse(input.markdown(), stages.stream().map(JourneyStage::getTitle).toList());
        boolean changed = false;
        for (int i = 0; i < stages.size(); i++) {
            JourneyStage stage = stages.get(i);
            requireStageResource(stage);
            if (!"MARKDOWN".equals(stage.effectiveFormat()))
                throw new IllegalStateException("Todos os conteúdos precisam estar em Markdown.");
            String body = parts.get(i).body();
            if (!Objects.equals(body, Objects.toString(stage.effectiveBody(), "").strip()))
                changed |= editLocalText(stage, body);
        }
        if (changed) journey.update(journey.getTitle(), journey.getDescription());
        return toView(journey);
    }
    public record MarkdownView(String markdown, Instant updatedAt) {}
    public record MarkdownInput(String markdown, Instant expectedUpdatedAt) {}

    private LearningResource requireStageResource(JourneyStage stage) {
        if (stage.getLearningResource() == null) {
            throw new IllegalStateException("Esta etapa não tem texto próprio para editar.");
        }
        return stage.getLearningResource();
    }

    private void requireSafeStructure(Journey journey, List<StageInput> inputs) {
        if (!composition.hasBindings(journey.getId())) return;
        Map<UUID, StageInput> requested = new HashMap<>();
        Set<UUID> existing = new HashSet<>(journey.getStages().stream().map(JourneyStage::getId).toList());
        for (StageInput input : inputs) {
            if (input == null) throw new IllegalArgumentException("Etapa inválida.");
            if (input.id() == null || input.id().isBlank()) continue;
            UUID id = parseUuid(input.id());
            if (id == null || !existing.contains(id) || requested.putIfAbsent(id,input) != null)
                throw new IllegalArgumentException("Identificador de etapa inválido ou repetido.");
        }
        for (JourneyStage stage : journey.getStages()) {
            if (!composition.hasStageBindings(stage.getId())) continue;
            StageInput target = requested.get(stage.getId());
            UUID source = stage.getLearningResource() == null ? null : stage.getLearningResource().getId();
            if (target == null || target.activityId() != null
                    || (target.itemType() != null && target.itemType() != JourneyItemType.CONTENT)
                    || (target.completionRule() != null && target.completionRule() != JourneyCompletionRule.MANUAL)
                    || !Objects.equals(source, target.learningResourceId()))
                throw new IllegalStateException("Preserve a etapa e os vínculos de simuladores; remova-os explicitamente no editor de composição quando permitido.");
        }
        if (journey.getStatus() != JourneyStatus.PUBLISHED) return;
        // Existing progress (including redeemed access), automatic activity results, or manual
        // chapter release make changing earlier progression ambiguous. Allow metadata and
        // appending new contents only; a safe reorder remains possible before study/release.
        boolean protectedProgress = journey.getReleasedChapterCount() != null
                || journey.getStages().stream().anyMatch(stage -> stage.getCompletionRule() != JourneyCompletionRule.MANUAL)
                || progressRepository.anyStudyStarted(existing);
        if (!protectedProgress) return;
        if (inputs.size() < journey.getStages().size())
            throw new IllegalStateException("A Jornada possui estudo ou liberação registrada. Preserve a sequência existente.");
        for (int i = 0; i < journey.getStages().size(); i++) {
            JourneyStage stage = journey.getStages().get(i);
            StageInput target = inputs.get(i);
            UUID section = stage.getSection() == null ? null : stage.getSection().getId();
            UUID activity = stage.getActivity() == null ? null : stage.getActivity().getId();
            UUID source = stage.getLearningResource() == null ? null : stage.getLearningResource().getId();
            JourneyUnlockRule unlock = i == 0 ? JourneyUnlockRule.IMMEDIATE :
                    Objects.requireNonNullElse(target.unlockRule(), JourneyUnlockRule.PREVIOUS_STAGE_COMPLETED);
            JourneyItemType type = Objects.requireNonNullElse(target.itemType(), target.activityId()==null?JourneyItemType.CONTENT:JourneyItemType.ACTIVITY);
            if (!Objects.equals(stage.getId(), parseUuid(target.id()))
                    || !Objects.equals(section, parseUuid(target.sectionId()))
                    || !Objects.equals(activity, target.activityId())
                    || !Objects.equals(source, target.learningResourceId())
                    || stage.getUnlockRule() != unlock || stage.getItemType() != type
                    || stage.getCompletionRule() != Objects.requireNonNullElse(target.completionRule(), JourneyCompletionRule.MANUAL))
                throw new IllegalStateException("A Jornada possui estudo ou liberação registrada. Preserve a sequência e as regras existentes.");
        }
        // Appending into an earlier chapter would change its released contents.
        Set<UUID> previousSections = new HashSet<>();
        journey.getStages().forEach(stage -> previousSections.add(stage.getSection()==null?null:stage.getSection().getId()));
        UUID lastSection = journey.getStages().getLast().getSection()==null?null:journey.getStages().getLast().getSection().getId();
        for (int i=journey.getStages().size();i<inputs.size();i++) {
            StageInput target=inputs.get(i);
            UUID section=parseUuid(target.sectionId());
            if (previousSections.contains(section) && !Objects.equals(section,lastSection))
                throw new IllegalStateException("Acrescente novos conteúdos ao final da sequência, sem reabrir capítulos anteriores.");
        }
    }

    private void requireNoStudyOnRemovedStages(Journey journey, List<StageInput> inputs) {
        Set<UUID> kept = new HashSet<>();
        inputs.forEach(input -> {
            UUID id = input == null ? null : parseUuid(input.id());
            if (id != null) kept.add(id);
        });
        List<JourneyStage> removed = journey.getStages().stream().filter(stage -> !kept.contains(stage.getId())).toList();
        if (removed.isEmpty()) return;
        for (JourneyStage stage : removed) {
            if (progressRepository.anyStudyStarted(List.of(stage.getId()))) {
                throw new IllegalStateException("Não é possível remover \"" + stage.getTitle()
                        + "\": alunos já começaram este conteúdo. Mantenha a etapa ou corrija o texto dela.");
            }
        }
    }

    @Transactional(readOnly = true)
    public JourneyProgressView progress(UUID journeyId, UUID enrollmentId) {
        Journey journey = requireJourney(journeyId);
        Enrollment enrollment = requireEnrollment(enrollmentId);
        requireSameClassroom(journey, enrollment);
        if (journey.getStatus() == JourneyStatus.DRAFT) {
            throw new IllegalStateException("A jornada ainda não foi publicada.");
        }
        return buildProgress(journey, enrollment);
    }

    @Transactional(readOnly = true)
    public List<ParticipantJourneyView> publishedForEnrollment(UUID classroomId, UUID enrollmentId) {
        Enrollment enrollment = requireEnrollment(enrollmentId);
        if (!enrollment.isActive() || !enrollment.getClassroom().getId().equals(classroomId)) {
            throw new IllegalArgumentException("A matrícula não pertence à turma informada.");
        }
        return journeyRepository.findByClassroomIdAndStatusOrderByUpdatedAtDesc(classroomId, JourneyStatus.PUBLISHED).stream()
                .map(journey -> {
                    JourneyProgressView progress = buildProgress(journey, enrollment);
                    StageProgressView current = progress.stages().stream()
                            .filter(stage -> stage.status() == JourneyStageProgressStatus.IN_PROGRESS
                                    || stage.status() == JourneyStageProgressStatus.AVAILABLE)
                            .findFirst()
                            .orElse(null);
                    return new ParticipantJourneyView(
                            journey.getId(), journey.getTitle(), journey.getDescription(), progress.percent(),
                            progress.completedStages(), progress.totalStages(), current, progress.stages()
                    );
                })
                .toList();
    }

    @Transactional
    public JourneyProgressView startStage(UUID journeyId, UUID stageId, UUID enrollmentId) {
        Journey journey = lockJourney(journeyId);
        Enrollment enrollment = requireEnrollment(enrollmentId);
        requireSameClassroom(journey, enrollment);
        JourneyStage stage = requireStage(journey, stageId);
        JourneyProgressView current = buildProgress(journey, enrollment);
        StageProgressView state = current.stages().stream().filter(item -> item.stageId().equals(stageId)).findFirst().orElseThrow();
        if (state.status() == JourneyStageProgressStatus.LOCKED) throw new IllegalStateException("A etapa ainda está bloqueada.");
        if (state.status() != JourneyStageProgressStatus.COMPLETED) {
            JourneyStageProgress progress = progressRepository.findByStageIdAndEnrollmentId(stageId, enrollmentId)
                    .orElseGet(() -> new JourneyStageProgress(stage, enrollment));
            progress.start(Instant.now());
            progressRepository.save(progress);
        }
        return buildProgress(journey, enrollment);
    }

    @Transactional
    public JourneyProgressView completeStage(UUID journeyId, UUID stageId, UUID enrollmentId) {
        Journey journey = lockJourney(journeyId);
        Enrollment enrollment = requireEnrollment(enrollmentId);
        requireSameClassroom(journey, enrollment);
        JourneyStage stage = requireStage(journey, stageId);
        if (stage.getCompletionRule() != JourneyCompletionRule.MANUAL) {
            throw new IllegalStateException("Esta etapa é concluída automaticamente pelo critério configurado.");
        }
        JourneyProgressView current = buildProgress(journey, enrollment);
        StageProgressView state = current.stages().stream().filter(item -> item.stageId().equals(stageId)).findFirst().orElseThrow();
        if (state.status() == JourneyStageProgressStatus.LOCKED) throw new IllegalStateException("A etapa ainda está bloqueada.");
        JourneyStageProgress progress = progressRepository.findByStageIdAndEnrollmentId(stageId, enrollmentId)
                .orElseGet(() -> new JourneyStageProgress(stage, enrollment));
        progress.complete(Instant.now());
        progressRepository.save(progress);
        return buildProgress(journey, enrollment);
    }

    private JourneyProgressView buildProgress(Journey journey, Enrollment enrollment) {
        Map<UUID, JourneyStageProgress> persisted = new HashMap<>();
        progressRepository.findByStageJourneyIdAndEnrollmentId(journey.getId(), enrollment.getId())
                .forEach(item -> persisted.put(item.getStage().getId(), item));

        List<StageProgressView> result = new ArrayList<>();
        boolean previousCompleted = true;
        int completedCount = 0;
        Map<JourneySection, Integer> chapterPositions = new LinkedHashMap<>();
        for (int index = 0; index < journey.getStages().size(); index++) {
            JourneyStage stage = journey.getStages().get(index);
            JourneyStageProgress stored = persisted.get(stage.getId());
            boolean completed = isCompleted(stage, enrollment, stored);
            Integer released = journey.getReleasedChapterCount();
            int chapterIndex = chapterPositions.computeIfAbsent(stage.getSection(), ignored -> chapterPositions.size());
            boolean teacherLocked = released != null && chapterIndex >= released;
            boolean unlocked = released != null ? !teacherLocked
                    : index == 0 || stage.getUnlockRule() == JourneyUnlockRule.IMMEDIATE || previousCompleted;
            JourneyStageProgressStatus status = teacherLocked
                    ? JourneyStageProgressStatus.LOCKED
                    : completed
                    ? JourneyStageProgressStatus.COMPLETED
                    : !unlocked
                        ? JourneyStageProgressStatus.LOCKED
                        : stored != null && stored.getStartedAt() != null
                            ? JourneyStageProgressStatus.IN_PROGRESS
                            : JourneyStageProgressStatus.AVAILABLE;
            if (completed) completedCount++;
            result.add(new StageProgressView(
                    stage.getId(), stage.getPosition(), stage.getTitle(), stage.getDescription(),
                    stage.getActivity() == null ? null : stage.getActivity().getId(),
                    stage.getUnlockRule(), stage.getCompletionRule(), status,
                    stored == null ? null : stored.getStartedAt(),
                    completed ? completionTimestamp(stage, enrollment, stored) : null,
                    teacherLocked ? "WAIT_FOR_TEACHER" : nextAction(stage, status)
            ));
            previousCompleted = completed;
        }
        int total = result.size();
        int percent = total == 0 ? 0 : Math.round((completedCount * 100f) / total);
        return new JourneyProgressView(journey.getId(), enrollment.getId(), completedCount, total, percent, result);
    }

    private boolean isCompleted(JourneyStage stage, Enrollment enrollment, JourneyStageProgress stored) {
        if (stage.getCompletionRule() == JourneyCompletionRule.MANUAL) {
            return stored != null && stored.getCompletedAt() != null;
        }
        Activity activity = stage.getActivity();
        if (activity == null) return false;
        Collection<ActivitySubmissionStatus> accepted = stage.getCompletionRule() == JourneyCompletionRule.ACTIVITY_GRADED
                ? List.of(ActivitySubmissionStatus.GRADED)
                : List.of(ActivitySubmissionStatus.SUBMITTED, ActivitySubmissionStatus.UNDER_REVIEW, ActivitySubmissionStatus.GRADED);
        return submissionRepository.existsByActivityIdAndEnrollmentIdAndStatusIn(activity.getId(), enrollment.getId(), accepted);
    }

    private Instant completionTimestamp(JourneyStage stage, Enrollment enrollment, JourneyStageProgress stored) {
        if (stage.getCompletionRule() == JourneyCompletionRule.MANUAL) {
            return stored == null ? null : stored.getCompletedAt();
        }
        if (stage.getActivity() == null) return null;
        Collection<ActivitySubmissionStatus> accepted = stage.getCompletionRule() == JourneyCompletionRule.ACTIVITY_GRADED
                ? List.of(ActivitySubmissionStatus.GRADED)
                : List.of(ActivitySubmissionStatus.SUBMITTED, ActivitySubmissionStatus.UNDER_REVIEW, ActivitySubmissionStatus.GRADED);
        return submissionRepository.findFirstByActivityIdAndEnrollmentIdAndStatusInOrderByUpdatedAtDesc(
                        stage.getActivity().getId(), enrollment.getId(), accepted
                )
                .map(submission -> submission.getStatus() == ActivitySubmissionStatus.SUBMITTED && submission.getSubmittedAt() != null
                        ? submission.getSubmittedAt()
                        : submission.getUpdatedAt())
                .orElse(null);
    }

    private String nextAction(JourneyStage stage, JourneyStageProgressStatus status) {
        if (status == JourneyStageProgressStatus.LOCKED) return "WAIT_FOR_PREVIOUS_STAGE";
        if (status == JourneyStageProgressStatus.COMPLETED) return "NONE";
        if (stage.getActivity() != null) return "OPEN_ACTIVITY";
        if (stage.getCompletionRule() == JourneyCompletionRule.MANUAL) return "COMPLETE_STAGE";
        return "NONE";
    }

    private void applyStages(Journey journey, List<StageInput> inputs) {
        List<StageInput> safe = inputs == null ? List.of() : inputs;
        Map<UUID, JourneyStage> existingStages = new HashMap<>();
        journey.getStages().forEach(stage -> existingStages.put(stage.getId(), stage));
        Map<UUID, JourneySection> existingSections = new HashMap<>();
        journey.getSections().forEach(section -> existingSections.put(section.getId(), section));
        Set<UUID> reusedStages = new HashSet<>();
        Set<UUID> reusedSections = new HashSet<>();
        Map<String, JourneySection> sectionsByKey = new LinkedHashMap<>();
        int sectionPosition = 0;
        List<JourneyStage> inherited = new ArrayList<>();

        for (int position = 0; position < safe.size(); position++) {
            StageInput input = safe.get(position);
            validateStage(input, position + 1);
            UUID requestedId = parseUuid(input.id());
            JourneyStage stage = requestedId == null ? null : existingStages.get(requestedId);
            if (stage == null) {
                stage = new JourneyStage(input.title().trim(), position);
                journey.addStage(stage);
            } else {
                reusedStages.add(stage.getId());
            }

            Activity activity = input.activityId() == null ? null : requireActivity(input.activityId());
            if (activity != null && !activity.getClassroom().getId().equals(journey.getClassroom().getId())) {
                throw new IllegalArgumentException("A atividade da etapa precisa pertencer à mesma turma da jornada.");
            }
            UUID currentResourceId = stage.getLearningResource() == null ? null : stage.getLearningResource().getId();
            UUID requestedResourceId = input.learningResourceId();
            boolean resourceAssociationChanged = !Objects.equals(currentResourceId, requestedResourceId);
            LearningResource resource = requestedResourceId == null ? null : resourceAssociationChanged
                    ? learningResourceRepository.findByIdForShare(requestedResourceId).orElseThrow(()->new ResourceNotFoundException("Recurso de aprendizagem não encontrado."))
                    : stage.getLearningResource();
            if (resourceAssociationChanged && resource != null && !resource.isLibraryVisible()
                    && (resource.getClassroom() == null || !resource.getClassroom().getId().equals(journey.getClassroom().getId()))) {
                throw new IllegalArgumentException("O recurso da etapa precisa pertencer à mesma turma ou estar disponível na Biblioteca.");
            }

            JourneySection section = null;
            String sectionTitle = clean(input.sectionTitle());
            UUID sectionId = parseUuid(input.sectionId());
            if (sectionId != null || sectionTitle != null) {
                String sectionKey = sectionId != null ? "id:" + sectionId : "title:" + sectionTitle.toLowerCase(Locale.ROOT);
                section = sectionsByKey.get(sectionKey);
                if (section == null) {
                    section = sectionId == null ? null : existingSections.get(sectionId);
                    if (section == null) {
                        section = new JourneySection(sectionTitle == null ? "Módulo " + (sectionPosition + 1) : sectionTitle, null, sectionPosition);
                        journey.addSection(section);
                    } else {
                        reusedSections.add(section.getId());
                        section.update(sectionTitle == null ? section.getTitle() : sectionTitle, section.getDescription(), sectionPosition);
                    }
                    sectionsByKey.put(sectionKey, section);
                    sectionPosition++;
                }
            }

            JourneyUnlockRule unlockRule = position == 0
                    ? JourneyUnlockRule.IMMEDIATE
                    : Objects.requireNonNullElse(input.unlockRule(), JourneyUnlockRule.PREVIOUS_STAGE_COMPLETED);
            JourneyCompletionRule completionRule = Objects.requireNonNullElse(input.completionRule(), JourneyCompletionRule.MANUAL);
            if (completionRule != JourneyCompletionRule.MANUAL && activity == null) {
                throw new IllegalArgumentException("Etapas concluídas por atividade precisam referenciar uma atividade.");
            }
            JourneyItemType itemType = input.itemType() != null
                    ? input.itemType()
                    : activity == null ? JourneyItemType.CONTENT : JourneyItemType.ACTIVITY;
            stage.updateConfiguration(input.title().trim(), clean(input.description()), position, activity, unlockRule, completionRule, section, itemType);
            if (resourceAssociationChanged) {
                if (journey.getStatus() == JourneyStatus.PUBLISHED && resource != null && resource.getFormat() == LearningResourceFormat.MARKDOWN
                        && !InteractiveSlots.extract(resource.getBody()).isEmpty())
                    throw new IllegalStateException("Use uma composição compatível antes de adicionar posições interativas à Jornada publicada.");
                if (resource == null) {
                    stage.detachLearningResource();
                } else {
                    stage.materializeResource(resource);
                    if (libraryComposition.hasBindings(resource.getId())) inherited.add(stage);
                }
            }
        }

        List<JourneyStage> staleStages = journey.getStages().stream()
                .filter(stage -> stage.getId() != null && existingStages.containsKey(stage.getId()) && !reusedStages.contains(stage.getId()))
                .toList();
        staleStages.forEach(journey::removeStage);

        Set<UUID> stillReferencedSectionIds = journey.getStages().stream()
                .map(JourneyStage::getSection)
                .filter(Objects::nonNull)
                .map(JourneySection::getId)
                .filter(Objects::nonNull)
                .collect(java.util.stream.Collectors.toSet());
        List<JourneySection> staleSections = journey.getSections().stream()
                .filter(section -> section.getId() != null
                        && existingSections.containsKey(section.getId())
                        && !reusedSections.contains(section.getId())
                        && !stillReferencedSectionIds.contains(section.getId()))
                .toList();
        staleSections.forEach(journey::removeSection);
        if (!inherited.isEmpty()) {
            journeyRepository.saveAndFlush(journey);
            for (JourneyStage stage : inherited) libraryComposition.inheritIntoDraft(stage);
        }
    }

    private boolean sameStageShape(Journey journey, List<StageInput> inputs) {
        if (inputs.size() != journey.getStages().size()) return false;
        for (int i = 0; i < inputs.size(); i++) {
            StageInput input = inputs.get(i);
            JourneyStage stage = journey.getStages().get(i);
            JourneyUnlockRule expectedUnlock = i == 0
                    ? JourneyUnlockRule.IMMEDIATE
                    : Objects.requireNonNullElse(input.unlockRule(), JourneyUnlockRule.PREVIOUS_STAGE_COMPLETED);
            JourneyCompletionRule expectedCompletion = Objects.requireNonNullElse(input.completionRule(), JourneyCompletionRule.MANUAL);
            UUID currentActivityId = stage.getActivity() == null ? null : stage.getActivity().getId();
            UUID currentResourceId = stage.getLearningResource() == null ? null : stage.getLearningResource().getId();
            UUID currentSectionId = stage.getSection() == null ? null : stage.getSection().getId();
            JourneyItemType expectedType = input.itemType() != null
                    ? input.itemType()
                    : input.activityId() == null ? JourneyItemType.CONTENT : JourneyItemType.ACTIVITY;
            if (!Objects.equals(parseUuid(input.id()), stage.getId())
                    || !Objects.equals(input.title() == null ? null : input.title().trim(), stage.getTitle())
                    || !Objects.equals(clean(input.description()), stage.getDescription())
                    || !Objects.equals(input.activityId(), currentActivityId)
                    || !Objects.equals(input.learningResourceId(), currentResourceId)
                    || !Objects.equals(parseUuid(input.sectionId()), currentSectionId)
                    || expectedType != stage.getItemType()
                    || expectedUnlock != stage.getUnlockRule()
                    || expectedCompletion != stage.getCompletionRule()) {
                return false;
            }
        }
        return true;
    }

    private void validatePublishable(Journey journey) {
        if (journey.getStatus() == JourneyStatus.ARCHIVED) throw new IllegalStateException("Jornada arquivada não pode ser publicada novamente.");
        if (journey.getStages().isEmpty()) throw new IllegalStateException("A jornada precisa ter ao menos uma etapa.");
        for (JourneyStage stage : journey.getStages()) {
            if (stage.getCompletionRule() != JourneyCompletionRule.MANUAL && stage.getActivity() == null) {
                throw new IllegalStateException("Toda etapa automática precisa referenciar uma atividade.");
            }
        }
    }

    private void validateInput(JourneyInput input) {
        if (input == null || input.classroomId() == null) throw new IllegalArgumentException("Turma é obrigatória.");
        if (input.title() == null || input.title().isBlank()) throw new IllegalArgumentException("Título da jornada é obrigatório.");
    }

    private void validateStage(StageInput input, int position) {
        if (input == null || input.title() == null || input.title().isBlank()) {
            throw new IllegalArgumentException("Etapa " + position + " precisa de um título.");
        }
    }

    private JourneyStage requireStage(Journey journey, UUID stageId) {
        return journey.getStages().stream().filter(stage -> stage.getId().equals(stageId)).findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Etapa da jornada não encontrada."));
    }

    private Journey lockJourney(UUID id) {
        return journeyRepository.lockForOverwrite(id).orElseThrow(() -> new ResourceNotFoundException("Jornada não encontrada."));
    }

    private Journey requireJourney(UUID id) {
        return journeyRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Jornada não encontrada."));
    }

    private Classroom requireClassroom(UUID id) {
        return classroomRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Turma não encontrada."));
    }

    private Enrollment requireEnrollment(UUID id) {
        return enrollmentRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Matrícula não encontrada."));
    }

    private Activity requireActivity(UUID id) {
        return activityRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Atividade não encontrada."));
    }

    private LearningResource requireLearningResource(UUID id) {
        return learningResourceRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Recurso de aprendizagem não encontrado."));
    }

    private void requireSameClassroom(Journey journey, Enrollment enrollment) {
        if (!journey.getClassroom().getId().equals(enrollment.getClassroom().getId())) {
            throw new IllegalArgumentException("A matrícula não pertence à turma desta jornada.");
        }
    }

    private JourneyView toView(Journey journey) {
        return new JourneyView(
                journey.getId(), journey.getClassroom().getId(), journey.getTitle(), journey.getDescription(), journey.getStatus(),
                journey.getStages().stream().sorted(Comparator.comparingInt(JourneyStage::getPosition)).map(stage -> new StageView(
                        stage.getId(), stage.getPosition(), stage.getTitle(), stage.getDescription(),
                        stage.getActivity() == null ? null : stage.getActivity().getId(),
                        stage.getUnlockRule(), stage.getCompletionRule(),
                        stage.getSection() == null ? null : stage.getSection().getId(),
                        stage.getSection() == null ? null : stage.getSection().getTitle(),
                        stage.getItemType(),
                        stage.getLearningResource() == null ? null : stage.getLearningResource().getId(),
                        stage.getResourceSnapshotRevision(),
                        stage.getLearningResource() == null ? null : stage.getLearningResource().getRevision(),
                        stage.getLearningResource() != null
                                && stage.getResourceSnapshotRevision() != null
                                && stage.getLearningResource().getRevision() > stage.getResourceSnapshotRevision()
                )).toList(),
                journey.getCreatedAt(), journey.getUpdatedAt(),
                journey.isCopyProtected(), journey.isOfflineAllowed(), journey.getReleasedChapterCount()
        );
    }

    private static UUID parseUuid(String value) {
        if (value == null || value.isBlank()) return null;
        try { return UUID.fromString(value); } catch (IllegalArgumentException ignored) { return null; }
    }

    private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }

    /** Null values preserve settings on UPDATE; new Journeys allow copy and optional downloads. */
    public record JourneyInput(UUID classroomId, String title, String description, List<StageInput> stages,
                               Boolean copyProtected, Boolean offlineAllowed) {
        public JourneyInput(UUID classroomId, String title, String description, List<StageInput> stages) {
            this(classroomId, title, description, stages, null, null);
        }
        public JourneyInput(UUID classroomId, String title, String description, List<StageInput> stages,
                            Boolean copyProtected) {
            this(classroomId, title, description, stages, copyProtected, null);
        }
    }
    public record StageInput(
            String id,
            String title,
            String description,
            UUID activityId,
            JourneyUnlockRule unlockRule,
            JourneyCompletionRule completionRule,
            String sectionId,
            String sectionTitle,
            JourneyItemType itemType,
            UUID learningResourceId
    ) {}
    public record StageContentView(UUID stageId, String title, String body, String format, boolean libraryMaterial, boolean readOnly,
                                   Instant updatedAt, boolean differsFromCurrentSource) {}
    public record StageContentInput(String body, Instant expectedUpdatedAt) {
        public StageContentInput(String body) { this(body, null); }
    }
    public record JourneyView(UUID id, UUID classroomId, String title, String description, JourneyStatus status,
                              List<StageView> stages, Instant createdAt, Instant updatedAt,
                              boolean copyProtected, boolean offlineAllowed, Integer releasedChapterCount) {
        /** Source-compatible overload for existing unit-test fixtures. */
        public JourneyView(UUID id, UUID classroomId, String title, String description, JourneyStatus status,
                           List<StageView> stages, Instant createdAt, Instant updatedAt,
                           boolean copyProtected, Integer releasedChapterCount) {
            this(id, classroomId, title, description, status, stages, createdAt, updatedAt,
                    copyProtected, false, releasedChapterCount);
        }
    }
    public record StageView(
            UUID id,
            int position,
            String title,
            String description,
            UUID activityId,
            JourneyUnlockRule unlockRule,
            JourneyCompletionRule completionRule,
            UUID sectionId,
            String sectionTitle,
            JourneyItemType itemType,
            UUID learningResourceId,
            Integer resourceSnapshotRevision,
            Integer resourceCurrentRevision,
            boolean resourceUpdateAvailable
    ) {}
    public record JourneyProgressView(UUID journeyId, UUID enrollmentId, int completedStages, int totalStages, int percent, List<StageProgressView> stages) {}
    public record ParticipantJourneyView(UUID journeyId, String title, String description, int percent, int completedStages, int totalStages, StageProgressView currentStage, List<StageProgressView> stages) {}
    public record StageProgressView(UUID stageId, int position, String title, String description, UUID activityId, JourneyUnlockRule unlockRule, JourneyCompletionRule completionRule, JourneyStageProgressStatus status, Instant startedAt, Instant completedAt, String nextAction) {}
}
