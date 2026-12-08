package br.com.arenadev.study;

import br.com.arenadev.achievement.AchievementService;
import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.content.InteractiveSlots;
import br.com.arenadev.content.LearningResource;
import br.com.arenadev.journey.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.nio.ByteBuffer;
import java.util.*;

@Service
public class JourneyStudyService {
    private final br.com.arenadev.content.media.ContentAssetService assets;
    /** v0.13.0 I8: media ceiling of one offline package (bytes are fetched per chapter and encrypted locally). */
    static final long MAX_OFFLINE_MEDIA_BYTES = 50L * 1024 * 1024;
    private final JourneyRepository journeys;
    private final EnrollmentRepository enrollments;
    private final JourneyStageProgressRepository progress;
    private final StudyAccessPolicy accessPolicy;
    private final StudentJourneyAccessRepository redeemedAccess;
    private final StudentJourneyStageProgressRepository redeemedProgress;
    private final AchievementService achievements;
    private final JourneyCompletionPolicy completionPolicy;
    private final JdbcTemplate jdbc;
    private final EntityManager entityManager;
    private final JourneyInteractiveCompositionService composition;
    private final br.com.arenadev.content.interactive.InteractiveCapabilityPolicy capabilities;

    public JourneyStudyService(
            JourneyRepository journeys,
            EnrollmentRepository enrollments,
            JourneyStageProgressRepository progress,
            StudyAccessPolicy accessPolicy,
            StudentJourneyAccessRepository redeemedAccess,
            StudentJourneyStageProgressRepository redeemedProgress,
            AchievementService achievements,
            JourneyCompletionPolicy completionPolicy,
            JdbcTemplate jdbc,
            EntityManager entityManager,
            br.com.arenadev.content.media.ContentAssetService assets,
            JourneyInteractiveCompositionService composition,
            br.com.arenadev.content.interactive.InteractiveCapabilityPolicy capabilities
    ) {
        this.assets = assets;
        this.composition = composition;
        this.capabilities = capabilities;
        this.journeys = journeys;
        this.enrollments = enrollments;
        this.progress = progress;
        this.accessPolicy = accessPolicy;
        this.redeemedAccess = redeemedAccess;
        this.redeemedProgress = redeemedProgress;
        this.achievements = achievements;
        this.completionPolicy = completionPolicy;
        this.jdbc = jdbc;
        this.entityManager = entityManager;
    }

    @Transactional(readOnly = true)
    public List<JourneyStudySummary> list(StudyPrincipal principal) {
        if (!principal.verifiedAccount()) requirePrincipalEnrollment(principal);
        Map<UUID, JourneyStudySummary> available = new LinkedHashMap<>();
        enrollments.findByStudentIdAndActiveTrue(principal.userId()).stream()
                .filter(enrollment -> principal.verifiedAccount()
                        ? accessPolicy.canAccessVerifiedAccountStudy(enrollment)
                        : accessPolicy.canAccessClassroomStudy(enrollment))
                .forEach(enrollment -> journeys.findByClassroomIdAndStatusOrderByUpdatedAtDesc(enrollment.getClassroom().getId(), JourneyStatus.PUBLISHED)
                        .forEach(journey -> available.put(journey.getId(), summary(journey, AccessContext.enrollment(enrollment)))));
        // Code redemption is not an OIDC authorization grant.
        if (!principal.verifiedAccount()) {
            redeemedAccess.findByStudentIdOrderByRedeemedAtDesc(principal.userId()).stream()
                    .filter(access -> access.getJourney().getStatus() == JourneyStatus.PUBLISHED)
                    .forEach(access -> available.putIfAbsent(access.getJourney().getId(), summary(access.getJourney(), AccessContext.redeemed(access))));
        }
        return available.values().stream()
                .sorted(Comparator.comparing(JourneyStudySummary::started).reversed()
                        .thenComparing(JourneyStudySummary::lastStudiedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    @Transactional(readOnly = true)
    public JourneyStudyView get(UUID journeyId, StudyPrincipal principal) {
        Journey journey = requireJourney(journeyId);
        AccessContext access = requireAccess(journey, principal);
        Projection projection = project(journey, access);
        return new JourneyStudyView(
                journey.getId(), journey.getTitle(), journey.getDescription(),
                projection.progress(), modules(journey, projection.states()), List.of(), journey.getReleasedChapterCount()
        );
    }


    @Transactional(readOnly = true)
    public JourneyStudyView preview(UUID journeyId) {
        Journey journey = requireJourney(journeyId);
        return previewView(journey);
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public JourneyContentDetailView previewContent(UUID journeyId, UUID contentId) {
        Journey journey = requireJourney(journeyId);
        JourneyStage stage = requireContent(journey, contentId);
        return detail(stage, StudyState.CURRENT, true);
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public JourneyContentDetailView content(UUID journeyId, UUID contentId, StudyPrincipal principal) {
        Journey journey = requireJourney(journeyId);
        AccessContext access = requireAccess(journey, principal);
        JourneyStage stage = requireContent(journey, contentId);
        StudyState state = project(journey, access).states().get(stage.getId());
        if (state == StudyState.LOCKED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este conteúdo ainda está bloqueado.");
        }
        return detail(stage, state, false);
    }

    /**
     * Account-only offline package. This is never called for a device claim or
     * teacher preview. Authorization, teacher opt-in and chapter release are
     * checked at the moment of download. Offline clients must revalidate before
     * replaying any progress: revocation is not instantaneous without a network.
     */
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public OfflineJourneySnapshot offlineSnapshot(UUID journeyId, StudyPrincipal principal) {
        if (!principal.verifiedAccount()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Conta verificada necessária.");
        }
        Journey journey = requireJourney(journeyId);
        AccessContext access = requireAccess(journey, principal);
        if (composition.hasBindings(journeyId) || journey.getStages().stream().anyMatch(JourneyStudyService::hasInteractiveMarkers)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Recursos interativos exigem acesso online nesta versão.");
        }
        if (!journey.isOfflineAllowed()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Download offline indisponível.");
        }
        JourneyStudyView view = view(journey, access);
        List<JourneyContentDetailView> contents = new ArrayList<>();
        int totalChars = 0;
        for (JourneyModuleView module : view.modules()) {
            for (JourneyContentView content : module.contents()) {
                if (content.state() == StudyState.LOCKED) continue;
                JourneyStage stage = requireContent(journey, content.id());
                JourneyContentDetailView detail = detail(stage, content.state(), false);
                // Text is embedded; managed media referenced by the chapter is listed (v0.13.0 I8,
                // package v2) and fetched by the client through the chapter's authorized endpoint.
                // External media, links and attachments are never fetched or cached.
                if (detail.body() == null || detail.body().isBlank()) continue;
                if (detail.format() == null
                        || !Set.of("MARKDOWN", "TEXT", "PLAIN_TEXT").contains(detail.format())) continue;
                totalChars += detail.body().length();
                if (contents.size() >= 80 || totalChars > 2_000_000) {
                    throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                            "Jornada excede o limite de conteúdo offline.");
                }
                contents.add(detail);
            }
        }
        if (contents.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Não há conteúdo de texto liberado para baixar.");
        }
        List<OfflineAsset> media = new ArrayList<>();
        long mediaBytes = 0;
        for (JourneyContentDetailView content : contents) {
            if (!"MARKDOWN".equals(content.format())) continue;
            for (UUID assetId : br.com.arenadev.content.ContentCanonicalizer.assetReferences(content.body())) {
                var asset = assets.find(assetId).orElse(null);
                if (asset == null) continue; // the reader shows its fallback; never fails the package
                mediaBytes += asset.sizeBytes();
                if (mediaBytes > MAX_OFFLINE_MEDIA_BYTES) {
                    throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                            "As imagens desta Jornada excedem o limite do download offline (50 MB).");
                }
                media.add(new OfflineAsset(content.id(), assetId, asset.mimeType(), asset.sizeBytes()));
            }
        }
        return new OfflineJourneySnapshot(OFFLINE_SCHEMA_VERSION, view, contents,
                journey.getUpdatedAt(), Instant.now().plus(java.time.Duration.ofDays(7)), media);
    }

    /** I8: separate offline projection; never resolve or serialize simulator documents. */
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public SelectiveOfflineSnapshot selectiveOfflineSnapshot(UUID journeyId, StudyPrincipal principal) {
        requireVerifiedOfflinePrincipal(principal);
        Journey journey = requireJourney(journeyId);
        AccessContext access = requireAccess(journey, principal);
        requireOfflineOptIn(journey);
        JourneyStudyView view = view(journey, access);
        List<OfflineContent> contents = new ArrayList<>();
        List<OfflineAsset> media = new ArrayList<>();
        int totalChars = 0;
        long mediaBytes = 0;
        boolean readable = false;
        for (JourneyModuleView module : view.modules()) {
            for (JourneyContentView content : module.contents()) {
                if (content.state() == StudyState.LOCKED) continue;
                JourneyStage stage = requireContent(journey, content.id());
                OfflineContent item = offlineContent(stage, content.state(), access);
                if (contents.size() >= 80) throw offlineLimit();
                contents.add(item);
                if (item.body() == null) continue;
                readable = true;
                totalChars += item.body().length();
                if (totalChars > 2_000_000) throw offlineLimit();
                if (!"MARKDOWN".equals(item.format())) continue;
                for (UUID assetId : br.com.arenadev.content.ContentCanonicalizer.assetReferences(item.body())) {
                    var asset = assets.find(assetId).orElse(null);
                    if (asset == null) continue;
                    mediaBytes += asset.sizeBytes();
                    if (mediaBytes > MAX_OFFLINE_MEDIA_BYTES) {
                        throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                                "As imagens desta Jornada excedem o limite do download offline (50 MB).");
                    }
                    media.add(new OfflineAsset(item.id(), assetId, asset.mimeType(), asset.sizeBytes()));
                }
            }
        }
        if (!readable) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Não há conteúdo de texto liberado para baixar.");
        return new SelectiveOfflineSnapshot(3, view, List.copyOf(contents), journey.getUpdatedAt(),
                Instant.now().plus(java.time.Duration.ofDays(7)), List.copyOf(media));
    }

    /** Replay is a separate operation, not an alias for online self-declared completion. */
    @Transactional
    public JourneyStudyView completeOffline(UUID journeyId, UUID contentId, String revision, StudyPrincipal principal) {
        requireVerifiedOfflinePrincipal(principal);
        if (revision == null || !revision.matches("[0-9a-f]{64}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Revisão offline inválida.");
        }
        Journey journey = journeys.lockForOverwrite(journeyId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada."));
        AccessContext access = requireAccess(journey, principal);
        // Hold the enrollment and mutable source stable until the completion commits.
        entityManager.refresh(access.enrollment(), LockModeType.PESSIMISTIC_READ);
        if (!access.enrollment().isActive() || !accessPolicy.canAccessVerifiedAccountStudy(access.enrollment())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada.");
        }
        requireOfflineOptIn(journey);
        JourneyStage stage = requireContent(journey, contentId);
        if (stage.getLearningResource() != null) {
            entityManager.refresh(stage.getLearningResource(), LockModeType.PESSIMISTIC_READ);
        }
        StudyState state = project(journey, access).states().get(stage.getId());
        if (state == StudyState.LOCKED) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Este conteúdo ainda está bloqueado.");
        OfflineContent item = offlineContent(stage, state, access);
        if (!item.completionAllowed() || !revision.equals(item.revision())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Conteúdo alterado ou não concluível offline. Revise a etapa online.");
        }
        if (state == StudyState.COMPLETED) return view(journey, access);
        saveComplete(stage, access);
        return view(journey, access, achievements.evaluate(principal.userId()));
    }

    private static void requireVerifiedOfflinePrincipal(StudyPrincipal principal) {
        if (!principal.verifiedAccount()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Conta verificada necessária.");
    }

    private static void requireOfflineOptIn(Journey journey) {
        if (!journey.isOfflineAllowed()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Download offline indisponível.");
    }

    private static ResponseStatusException offlineLimit() {
        return new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Jornada excede o limite de conteúdo offline.");
    }

    private OfflineContent offlineContent(JourneyStage stage, StudyState state, AccessContext access) {
        LearningResource resource = stage.getLearningResource();
        String body = stage.effectiveBody(), format = stage.effectiveFormat();
        boolean snapshot = stage.getResourceSnapshotFormat() != null;
        String sourceUrl = snapshot ? stage.getResourceSnapshotSourceUrl() : resource == null ? null : resource.getSourceUrl();
        String sourceLabel = snapshot ? stage.getResourceSnapshotSourceLabel() : resource == null ? null : resource.getSourceLabel();
        boolean protectedCopy = stage.getJourney().isCopyProtected() || (resource != null && resource.isCopyProtected());
        boolean interactive = composition.hasStageBindings(stage.getId()) || hasInteractiveMarkers(stage);
        boolean readable = body != null && !body.isBlank() && format != null
                && Set.of("MARKDOWN", "TEXT", "PLAIN_TEXT").contains(format);
        if (interactive && readable) {
            try { readable = "MARKDOWN".equals(format) && InteractiveSlots.hasReadableContent(body); }
            catch (IllegalArgumentException invalid) { readable = false; }
        }
        OfflineAvailability availability = !readable ? OfflineAvailability.ONLINE_ONLY
                : interactive ? OfflineAvailability.PARTIAL : OfflineAvailability.FULL;
        boolean completionAllowed = availability == OfflineAvailability.FULL
                && stage.getCompletionRule() == JourneyCompletionRule.MANUAL
                && stage.getItemType() == JourneyItemType.CONTENT && stage.getActivity() == null;
        String revision = completionAllowed ? offlineRevision(stage, access, body, format, sourceUrl, sourceLabel, protectedCopy) : null;
        String notice = switch (availability) {
            case FULL -> completionAllowed ? null : "Esta etapa exige conclusão online.";
            case PARTIAL -> "Texto disponível offline. Conecte-se para interagir e concluir.";
            case ONLINE_ONLY -> "Esta etapa exige conexão.";
        };
        return new OfflineContent(stage.getId(), stage.getTitle(), stage.getDescription(), state,
                readable ? body : null, readable ? format : null, readable ? sourceUrl : null,
                readable ? sourceLabel : null, protectedCopy, availability, completionAllowed, revision, notice);
    }

    /** Length-prefixed fields avoid ambiguous concatenation. This is a revision
     * precondition, not an authentication token or proof of time spent offline. */
    private static String offlineRevision(JourneyStage stage, AccessContext access, String body, String format,
                                          String url, String label, boolean copyProtected) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            LearningResource resource = stage.getLearningResource();
            Object[] fields = {"offline-v3", stage.getJourney().getId(), stage.getId(), access.enrollment().getId(),
                    stage.getUpdatedAt(), stage.getPosition(), stage.getTitle(), stage.getDescription(), stage.getUnlockRule(),
                    stage.getCompletionRule(), stage.getItemType(), resource == null ? null : resource.getId(),
                    stage.getResourceSnapshotRevision(), stage.getResourceSnapshotFormat() == null && resource != null ? resource.getRevision() : null,
                    body, format, url, label, copyProtected};
            for (Object field : fields) {
                byte[] bytes = field == null ? null : field.toString().getBytes(StandardCharsets.UTF_8);
                digest.update(ByteBuffer.allocate(4).putInt(bytes == null ? -1 : bytes.length).array());
                if (bytes != null) digest.update(bytes);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 indisponível.", impossible);
        }
    }

    @Transactional
    public JourneyStudyView start(UUID journeyId, UUID contentId, StudyPrincipal principal) {
        Journey journey = journeys.lockForOverwrite(journeyId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada."));
        AccessContext access = requireAccess(journey, principal);
        JourneyStage stage = requireContent(journey, contentId);
        StudyState state = project(journey, access).states().get(stage.getId());
        if (state == StudyState.LOCKED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este conteúdo ainda está bloqueado.");
        }
        requireInteractiveDeliverable(stage);
        if (state != StudyState.COMPLETED) {
            saveStart(stage, access);
        }
        return view(journey, access);
    }

    @Transactional
    public JourneyStudyView complete(UUID journeyId, UUID contentId, StudyPrincipal principal) {
        Journey journey = journeys.lockForOverwrite(journeyId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada."));
        AccessContext access = requireAccess(journey, principal);
        JourneyStage stage = requireContent(journey, contentId);
        StudyState state = project(journey, access).states().get(stage.getId());
        if (state == StudyState.LOCKED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este conteúdo ainda está bloqueado.");
        }
        // Automatic completion belongs to the submission/assessment source of truth.
        // Do not manufacture a manual progress row or achievement in the Learn path.
        if (stage.getCompletionRule() != JourneyCompletionRule.MANUAL) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Esta etapa depende da entrega ou avaliação da atividade.");
        }
        requireInteractiveDeliverable(stage);
        saveComplete(stage, access);
        List<AchievementService.AchievementView> unlocked = achievements.evaluate(principal.userId());
        return view(journey, access, unlocked);
    }


    private JourneyStudyView previewView(Journey journey) {
        Map<UUID, StudyState> states = new LinkedHashMap<>();
        journey.getStages().forEach(stage -> states.put(stage.getId(), StudyState.CURRENT));
        return new JourneyStudyView(journey.getId(), journey.getTitle(), journey.getDescription(),
                new JourneyProgressSummary(0, journey.getStages().size(), 0), modules(journey, states), List.of(), journey.getReleasedChapterCount());
    }

    private JourneyStudyView view(Journey journey, AccessContext access) {
        return view(journey, access, List.of());
    }

    private JourneyStudyView view(Journey journey, AccessContext access, List<AchievementService.AchievementView> unlocked) {
        Projection projection = project(journey, access);
        return new JourneyStudyView(journey.getId(), journey.getTitle(), journey.getDescription(),
                projection.progress(), modules(journey, projection.states()), unlocked, journey.getReleasedChapterCount());
    }

    private JourneyStudySummary summary(Journey journey, AccessContext access) {
        Projection projection = project(journey, access);
        JourneyStage current = journey.getStages().stream()
                .filter(stage -> projection.states().get(stage.getId()) == StudyState.CURRENT)
                .findFirst().orElse(null);
        return new JourneyStudySummary(
                journey.getId(), journey.getTitle(), journey.getDescription(), projection.progress(),
                current == null ? null : current.getId(), current == null ? null : current.getTitle(),
                projection.started(), projection.lastStudiedAt(),
                journey.getClassroom().getId(), journey.getClassroom().getName(), journey.getClassroom().getCode(),
                journey.isOfflineAllowed()
        );
    }

    private Projection project(Journey journey, AccessContext access) {
        Map<UUID, ProgressState> persisted = new HashMap<>();
        if (access.enrollment() != null) {
            progress.findByStageJourneyIdAndEnrollmentId(journey.getId(), access.enrollment().getId())
                    .forEach(item -> persisted.put(item.getStage().getId(), new ProgressState(item.getCompletedAt(), item.getUpdatedAt())));
        } else {
            redeemedProgress.findByStageJourneyIdAndAccessId(journey.getId(), access.redeemed().getId())
                    .forEach(item -> persisted.put(item.getStage().getId(), new ProgressState(item.getCompletedAt(), item.getUpdatedAt())));
        }
        var automatic = completionPolicy.automatic(access.enrollment(), journey.getStages());
        Map<UUID, StudyState> states = new LinkedHashMap<>(); boolean currentAssigned = false; int completed = 0;
        Integer released = journey.getReleasedChapterCount();
        Map<JourneySection, Integer> chapterPositions = new LinkedHashMap<>();
        for (JourneyStage stage : journey.getStages()) {
            int chapterIndex = chapterPositions.computeIfAbsent(stage.getSection(), ignored -> chapterPositions.size());
            ProgressState item = persisted.get(stage.getId());
            boolean done = completionPolicy.completedAt(stage, item == null ? null : item.completedAt(), automatic) != null;
            if (done) completed++;
            // A teacher gate overrides the legacy completion sequence only inside
            // the explicitly released prefix. Prior completed progress remains recorded.
            StudyState state;
            if (released != null) {
                if (chapterIndex >= released) state = StudyState.LOCKED;
                else if (done) state = StudyState.COMPLETED;
                else if (!currentAssigned) { state = StudyState.CURRENT; currentAssigned = true; }
                else state = StudyState.AVAILABLE;
            } else if (done) {
                state = StudyState.COMPLETED;
            } else if (!currentAssigned) {
                state = StudyState.CURRENT;
                currentAssigned = true;
            } else {
                state = StudyState.LOCKED;
            }
            states.put(stage.getId(), state);
        }
        int total = journey.getStages().size(); int percent = total == 0 ? 0 : Math.round(completed * 100f / total);
        Instant lastStudiedAt = java.util.stream.Stream.concat(persisted.values().stream().map(ProgressState::updatedAt), automatic.values().stream())
                .filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
        return new Projection(states, new JourneyProgressSummary(completed, total, percent), !persisted.isEmpty() || !automatic.isEmpty(), lastStudiedAt);
    }

    private AccessContext requireAccess(Journey journey, StudyPrincipal principal) {
        if (journey.getStatus() != JourneyStatus.PUBLISHED) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada.");
        Optional<Enrollment> enrollment = enrollments.findByStudentIdAndClassroomIdAndActiveTrue(principal.userId(), journey.getClassroom().getId());
        if (principal.verifiedAccount()) {
            return enrollment.filter(accessPolicy::canAccessVerifiedAccountStudy)
                    .map(AccessContext::enrollment)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada."));
        }
        if (enrollment.filter(accessPolicy::canAccessClassroomStudy).isPresent()) return AccessContext.enrollment(enrollment.get());
        return redeemedAccess.findByStudentIdAndJourneyId(principal.userId(), journey.getId())
                .map(AccessContext::redeemed)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada."));
    }

    private void saveStart(JourneyStage stage, AccessContext access) {
        if (access.enrollment() != null) {
            JourneyStageProgress entity = lockedEnrollmentProgress(stage, access.enrollment());
            entity.start(Instant.now());
        } else {
            StudentJourneyStageProgress entity = redeemedProgress.findByStageIdAndAccessId(stage.getId(), access.redeemed().getId()).orElseGet(() -> new StudentJourneyStageProgress(stage, access.redeemed()));
            entity.start(Instant.now()); redeemedProgress.save(entity);
        }
    }

    private void saveComplete(JourneyStage stage, AccessContext access) {
        if (access.enrollment() != null) {
            JourneyStageProgress entity = lockedEnrollmentProgress(stage, access.enrollment());
            entity.complete(Instant.now());
        } else {
            StudentJourneyStageProgress entity = redeemedProgress.findByStageIdAndAccessId(stage.getId(), access.redeemed().getId()).orElseGet(() -> new StudentJourneyStageProgress(stage, access.redeemed()));
            entity.complete(Instant.now()); redeemedProgress.save(entity);
        }
    }

    /**
     * One academic progress row per stage and enrollment, even when the same
     * account is used simultaneously on two devices. The insert is idempotent;
     * the refresh acquires a PostgreSQL row lock AND reloads potentially stale
     * JPA state previously read during the access projection.
     *
     * Use a database constraint rather than a JVM lock, so this also works
     * across application replicas without another migration.
     */
    private JourneyStageProgress lockedEnrollmentProgress(JourneyStage stage, Enrollment enrollment) {
        jdbc.update("""
                insert into journey_stage_progress (id, journey_stage_id, enrollment_id)
                values (?, ?, ?)
                on conflict (journey_stage_id, enrollment_id) do nothing
                """, UUID.randomUUID(), stage.getId(), enrollment.getId());
        JourneyStageProgress entity = progress.findByStageIdAndEnrollmentId(stage.getId(), enrollment.getId())
                .orElseThrow(() -> new IllegalStateException("Progresso de matrícula não encontrado após inserção."));
        entityManager.refresh(entity, LockModeType.PESSIMISTIC_WRITE);
        return entity;
    }

    private List<JourneyModuleView> modules(Journey journey, Map<UUID, StudyState> states) {
        Map<String, ModuleBuilder> modules = new LinkedHashMap<>();
        for (JourneyStage stage : journey.getStages()) {
            JourneySection section = stage.getSection();
            String key = section == null ? "__default" : section.getId().toString();
            ModuleBuilder module = modules.computeIfAbsent(key, ignored -> new ModuleBuilder(
                    section == null ? null : section.getId(),
                    section == null ? "Conteúdo" : section.getTitle(),
                    section == null ? null : section.getDescription(),
                    new ArrayList<>()
            ));
            module.contents().add(contentView(stage, states.get(stage.getId())));
        }
        return modules.values().stream()
                .map(module -> new JourneyModuleView(module.id(), module.title(), module.description(), List.copyOf(module.contents())))
                .toList();
    }

    private JourneyContentView contentView(JourneyStage stage, StudyState state) {
        LearningResource resource = stage.getLearningResource();
        boolean hasSnapshot = stage.getResourceSnapshotFormat() != null;
        boolean hasExternalSource = hasSnapshot
                ? stage.getResourceSnapshotSourceUrl() != null || stage.getResourceSnapshotSourceLabel() != null
                : resource != null && (resource.getSourceUrl() != null || resource.getSourceLabel() != null);
        return new JourneyContentView(stage.getId(), stage.getTitle(), stage.getDescription(), state,
                resource == null ? null : resource.getId(), hasExternalSource);
    }

    /**
     * ADR-0090 / I6b.0: a stage with interactive placements (or interactive markers) is
     * never delivered as if it were empty. When delivery is not allowed, or the
     * composition is incomplete, the detail says so explicitly and start/complete are
     * refused, so no progress, XP or achievement derives from an unavailable stage.
     * Inconsistent pinned revisions keep failing the whole request (409) as before.
     */
    private InteractiveDelivery interactiveDelivery(JourneyStage stage, boolean teacherPreview) {
        boolean bound = composition.hasStageBindings(stage.getId());
        boolean markers = hasInteractiveMarkers(stage);
        if (!bound && !markers) return InteractiveDelivery.NONE;
        String blocked = teacherPreview ? capabilities.teacherPreviewUnavailableReason()
                : capabilities.deliveryUnavailableReason();
        if (blocked != null) return InteractiveDelivery.unavailable(blocked);
        if (!bound) return InteractiveDelivery.unavailable(
                "Esta etapa contém posições interativas sem recurso associado. Avise o professor.");
        return new InteractiveDelivery(InteractiveStatus.AVAILABLE, null, composition.studyPlacements(stage));
    }

    private void requireInteractiveDeliverable(JourneyStage stage) {
        InteractiveDelivery delivery = interactiveDelivery(stage, false);
        if (delivery.status() == InteractiveStatus.UNAVAILABLE) {
            throw new InteractiveUnavailableException(delivery.notice());
        }
    }

    private static boolean hasInteractiveMarkers(JourneyStage stage) {
        LearningResource resource = stage.getLearningResource();
        boolean snapshot = stage.getResourceSnapshotFormat() != null;
        String format = snapshot ? stage.getResourceSnapshotFormat() : resource == null ? null : resource.getFormat().name();
        String body = snapshot ? stage.getResourceSnapshotBody() : resource == null ? null : resource.getBody();
        if (!"MARKDOWN".equals(format) || body == null || !body.contains(InteractiveSlots.FENCE)) return false;
        try {
            return !InteractiveSlots.extract(body).isEmpty();
        } catch (IllegalArgumentException invalidMarker) {
            return true; // malformed marker: explicit unavailability, never rendered as success
        }
    }

    private JourneyContentDetailView detail(JourneyStage stage, StudyState state, boolean teacherPreview) {
        InteractiveDelivery interactive = interactiveDelivery(stage, teacherPreview);
        LearningResource resource = stage.getLearningResource();
        return new JourneyContentDetailView(
                stage.getId(), stage.getTitle(), stage.getDescription(), state,
                resource == null ? null : resource.getId(),
                stage.getResourceSnapshotFormat() != null ? stage.getResourceSnapshotBody() : resource == null ? null : resource.getBody(),
                stage.getResourceSnapshotFormat() != null ? stage.getResourceSnapshotFormat() : resource == null ? null : resource.getFormat().name(),
                stage.getResourceSnapshotFormat() != null ? stage.getResourceSnapshotSourceUrl() : resource == null ? null : resource.getSourceUrl(),
                stage.getResourceSnapshotFormat() != null ? stage.getResourceSnapshotSourceLabel() : resource == null ? null : resource.getSourceLabel(),
                stage.getJourney().isCopyProtected() || (resource != null && resource.isCopyProtected()),
                interactive.placements(), interactive.status(), interactive.notice(), stage.getCompletionRule()
        );
    }

    private Enrollment requirePrincipalEnrollment(StudyPrincipal principal) {
        Enrollment enrollment = enrollments.findById(principal.enrollmentId())
                .filter(Enrollment::isActive)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Matrícula ativa não encontrada."));
        if (!enrollment.getClassroom().getId().equals(principal.classroomId())
                || !enrollment.getStudent().getId().equals(principal.userId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "A identidade de estudo não pertence a esta matrícula.");
        }
        return enrollment;
    }


    private Journey requireJourney(UUID journeyId) {
        return journeys.findById(journeyId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jornada não encontrada."));
    }

    private JourneyStage requireContent(Journey journey, UUID contentId) {
        return journey.getStages().stream().filter(stage -> stage.getId().equals(contentId)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conteúdo não encontrado nesta jornada."));
    }

    public enum StudyState { COMPLETED, CURRENT, AVAILABLE, LOCKED }
    public record JourneyProgressSummary(int completedContents, int totalContents, int percent) {}
    public record JourneyStudySummary(UUID id, String title, String description, JourneyProgressSummary progress, UUID currentContentId, String currentContentTitle, boolean started, Instant lastStudiedAt, UUID classroomId, String classroomName, String classroomCode, boolean offlineAllowed) {}
    public record JourneyStudyView(UUID id, String title, String description, JourneyProgressSummary progress, List<JourneyModuleView> modules, List<AchievementService.AchievementView> newlyUnlockedAchievements, Integer releasedChapterCount) {}
    /** v2 (v0.13.0 I8): adds {@code assets}. The reader keeps opening packages stored as v1. */
    public static final int OFFLINE_SCHEMA_VERSION = 2;

    public record OfflineJourneySnapshot(int schemaVersion, JourneyStudyView journey,
                                         List<JourneyContentDetailView> contents,
                                         Instant updatedAt, Instant expiresAt,
                                         List<OfflineAsset> assets) {}

    public enum OfflineAvailability { FULL, PARTIAL, ONLINE_ONLY }
    public record OfflineContent(UUID id, String title, String description, StudyState state,
                                 String body, String format, String sourceUrl, String sourceLabel,
                                 boolean copyProtected, OfflineAvailability availability,
                                 boolean completionAllowed, String revision, String notice) {}
    public record SelectiveOfflineSnapshot(int schemaVersion, JourneyStudyView journey,
                                           List<OfflineContent> contents, Instant updatedAt,
                                           Instant expiresAt, List<OfflineAsset> assets) {}

    /** Managed media of one chapter; bytes come from the chapter's authorized asset endpoint. */
    public record OfflineAsset(UUID contentId, UUID assetId, String mimeType, long sizeBytes) {}
    public record JourneyModuleView(UUID id, String title, String description, List<JourneyContentView> contents) {}
    public record JourneyContentView(UUID id, String title, String description, StudyState state, UUID resourceId, boolean hasExternalSource) {}
    /** copyProtected: the Journey or the linked material forbids copying in the reader. */
    public record JourneyContentDetailView(UUID id, String title, String description, StudyState state, UUID resourceId, String body, String format, String sourceUrl, String sourceLabel, boolean copyProtected, List<JourneyInteractiveCompositionService.StudyPlacement> interactive,
                                           InteractiveStatus interactiveStatus, String interactiveNotice, JourneyCompletionRule completionRule) {}
    /** NONE: conventional stage. UNAVAILABLE: explicit notice; start/complete refused (ADR-0090). */
    public enum InteractiveStatus { NONE, AVAILABLE, UNAVAILABLE }
    private record InteractiveDelivery(InteractiveStatus status, String notice,
                                       List<JourneyInteractiveCompositionService.StudyPlacement> placements) {
        static final InteractiveDelivery NONE = new InteractiveDelivery(InteractiveStatus.NONE, null, List.of());
        static InteractiveDelivery unavailable(String notice) {
            return new InteractiveDelivery(InteractiveStatus.UNAVAILABLE, notice, List.of());
        }
    }
    private record Projection(Map<UUID, StudyState> states, JourneyProgressSummary progress, boolean started, Instant lastStudiedAt) {}
    private record ProgressState(Instant completedAt, Instant updatedAt) {}
    private record AccessContext(Enrollment enrollment, StudentJourneyAccess redeemed) {
        static AccessContext enrollment(Enrollment value) { return new AccessContext(value, null); }
        static AccessContext redeemed(StudentJourneyAccess value) { return new AccessContext(null, value); }
    }
    private record ModuleBuilder(UUID id, String title, String description, List<JourneyContentView> contents) {}
}
