package br.com.arenadev.achievement;

import br.com.arenadev.classroom.Student;
import br.com.arenadev.classroom.StudentRepository;
import br.com.arenadev.journey.JourneyStage;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.journey.JourneyCompletionPolicy;
import br.com.arenadev.journey.JourneyCompletionRule;
import br.com.arenadev.journey.JourneyRepository;
import br.com.arenadev.journey.JourneyStatus;
import br.com.arenadev.journey.JourneyStageProgressRepository;
import br.com.arenadev.study.StudentJourneyStageProgressRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class AchievementService {
    private final StudentAchievementRepository achievements;
    private final StudentRepository students;
    private final JourneyStageProgressRepository enrollmentProgress;
    private final StudentJourneyStageProgressRepository redeemedProgress;
    private final EnrollmentRepository enrollments;
    private final JourneyRepository journeys;
    private final JourneyCompletionPolicy completionPolicy;

    public AchievementService(
            StudentAchievementRepository achievements,
            StudentRepository students,
            JourneyStageProgressRepository enrollmentProgress,
            StudentJourneyStageProgressRepository redeemedProgress,
            EnrollmentRepository enrollments, JourneyRepository journeys, JourneyCompletionPolicy completionPolicy
    ) {
        this.achievements = achievements;
        this.students = students;
        this.enrollmentProgress = enrollmentProgress;
        this.redeemedProgress = redeemedProgress;
        this.enrollments = enrollments;
        this.journeys = journeys;
        this.completionPolicy = completionPolicy;
    }

    @Transactional
    public List<AchievementView> evaluate(UUID studentId) {
        Student student = students.findById(studentId).orElseThrow();
        List<AchievementView> unlocked = new ArrayList<>();
        // Explicit study mutation is the only existing persistence path.
        milestones(completedStages(studentId)).forEach((code, evidence) ->
                unlock(student, code, evidence.sourceType(), evidence.sourceId(), evidence.completedAt()).ifPresent(unlocked::add));
        return List.copyOf(unlocked);
    }

    @Transactional(readOnly = true)
    public AchievementSummary list(UUID studentId) {
        Map<AchievementCode, StudentAchievement> stored = new EnumMap<>(AchievementCode.class);
        achievements.findByStudentIdOrderByUnlockedAtAsc(studentId).forEach(item -> stored.put(item.getCode(), item));
        // Historical awarded badges stay awarded. New evidence is projected, not inserted on GET.
        var current = milestones(completedStages(studentId));
        List<AchievementView> items = Arrays.stream(AchievementCode.values()).map(code -> {
            if (stored.containsKey(code)) return view(code, stored.get(code));
            var evidence = current.get(code);
            return new AchievementView(code, code.title(), code.description(), evidence != null,
                    evidence == null ? null : evidence.completedAt());
        }).toList();
        return new AchievementSummary((int) items.stream().filter(AchievementView::unlocked).count(), items.size(), items);
    }

    private Map<AchievementCode, Evidence> milestones(List<CompletedStage> completed) {
        Map<AchievementCode, Evidence> result = new EnumMap<>(AchievementCode.class);
        if (completed.isEmpty()) return result;
        CompletedStage first = completed.getFirst();
        result.put(AchievementCode.FIRST_CONTENT_COMPLETED,
                new Evidence(AchievementSourceType.JOURNEY_STAGE, first.stage().getId(), first.completedAt()));
        firstCompletedSection(completed).ifPresent(section ->
                result.put(AchievementCode.FIRST_MODULE_COMPLETED,
                        new Evidence(AchievementSourceType.JOURNEY_SECTION, section.sourceId(), section.completedAt())));
        firstCompletedJourney(completed).ifPresent(journey ->
                result.put(AchievementCode.FIRST_JOURNEY_COMPLETED,
                        new Evidence(AchievementSourceType.JOURNEY, journey.sourceId(), journey.completedAt())));
        return result;
    }

    private Optional<AchievementView> unlock(Student student, AchievementCode code, AchievementSourceType sourceType, UUID sourceId, Instant when) {
        if (achievements.findByStudentIdAndCode(student.getId(), code).isPresent()) return Optional.empty();
        StudentAchievement saved = achievements.saveAndFlush(new StudentAchievement(student, code, sourceType, sourceId, when));
        return Optional.of(view(code, saved));
    }

    private List<CompletedStage> completedStages(UUID studentId) {
        List<CompletedStage> result = new ArrayList<>();
        enrollmentProgress.findByEnrollmentStudentIdAndCompletedAtIsNotNull(studentId)
                .stream().filter(item -> item.getStage().getCompletionRule() == JourneyCompletionRule.MANUAL)
                .forEach(item -> result.add(new CompletedStage(item.getStage(), item.getCompletedAt())));
        redeemedProgress.findByAccessStudentIdAndCompletedAtIsNotNull(studentId)
                .stream().filter(item -> item.getStage().getCompletionRule() == JourneyCompletionRule.MANUAL)
                .forEach(item -> result.add(new CompletedStage(item.getStage(), item.getCompletedAt())));
        // Only active classroom enrollments grant new automatic academic evidence.
        for (var enrollment : enrollments.findByStudentIdAndActiveTrue(studentId)) {
            if (!enrollment.getClassroom().isActive()) continue;
            var stages = journeys.findByClassroomIdAndStatusOrderByUpdatedAtDesc(
                    enrollment.getClassroom().getId(), JourneyStatus.PUBLISHED).stream()
                    .flatMap(journey -> journey.getStages().stream()).toList();
            var automatic = completionPolicy.automatic(enrollment, stages);
            for (var stage : stages) {
                Instant when = completionPolicy.completedAt(stage, null, automatic);
                if (when != null) result.add(new CompletedStage(stage, when));
            }
        }
        Map<UUID, CompletedStage> distinct = new LinkedHashMap<>();
        result.stream().sorted(Comparator.comparing(CompletedStage::completedAt).thenComparing(item -> item.stage().getId()))
                .forEach(item -> distinct.putIfAbsent(item.stage().getId(), item));
        return List.copyOf(distinct.values());
    }

    private Optional<Milestone> firstCompletedSection(List<CompletedStage> completed) {
        Map<UUID, List<CompletedStage>> bySection = new LinkedHashMap<>();
        completed.stream().filter(item -> item.stage().getSection() != null)
                .forEach(item -> bySection.computeIfAbsent(item.stage().getSection().getId(), ignored -> new ArrayList<>()).add(item));
        return bySection.values().stream().map(items -> {
            JourneyStage sample = items.getFirst().stage();
            long total = sample.getJourney().getStages().stream()
                    .filter(stage -> stage.getSection() != null && stage.getSection().getId().equals(sample.getSection().getId())).count();
            if (total == 0 || items.size() < total) return null;
            Instant completedAt = items.stream().map(CompletedStage::completedAt).max(Comparator.naturalOrder()).orElseThrow();
            return new Milestone(sample.getSection().getId(), completedAt);
        }).filter(Objects::nonNull).min(Comparator.comparing(Milestone::completedAt));
    }

    private Optional<Milestone> firstCompletedJourney(List<CompletedStage> completed) {
        Map<UUID, List<CompletedStage>> byJourney = new LinkedHashMap<>();
        completed.forEach(item -> byJourney.computeIfAbsent(item.stage().getJourney().getId(), ignored -> new ArrayList<>()).add(item));
        return byJourney.values().stream().map(items -> {
            JourneyStage sample = items.getFirst().stage();
            long total = sample.getJourney().getStages().size();
            if (total == 0 || items.size() < total) return null;
            Instant completedAt = items.stream().map(CompletedStage::completedAt).max(Comparator.naturalOrder()).orElseThrow();
            return new Milestone(sample.getJourney().getId(), completedAt);
        }).filter(Objects::nonNull).min(Comparator.comparing(Milestone::completedAt));
    }

    private AchievementView view(AchievementCode code, StudentAchievement achievement) {
        return new AchievementView(code, code.title(), code.description(), achievement != null,
                achievement == null ? null : achievement.getUnlockedAt());
    }

    public record AchievementSummary(int unlocked, int total, List<AchievementView> items) {}
    public record AchievementView(AchievementCode code, String title, String description, boolean unlocked, Instant unlockedAt) {}
    private record CompletedStage(JourneyStage stage, Instant completedAt) {}
    private record Milestone(UUID sourceId, Instant completedAt) {}
    private record Evidence(AchievementSourceType sourceType, UUID sourceId, Instant completedAt) {}
}
