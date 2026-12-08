package br.com.arenadev.journey;

import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.submission.ActivitySubmissionRepository;
import br.com.arenadev.submission.ActivitySubmissionStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

/** Read-only academic evidence. Authorization and navigation remain caller responsibilities. */
@Service
public class JourneyCompletionPolicy {
    private static final Set<ActivitySubmissionStatus> DELIVERED = Set.of(
            ActivitySubmissionStatus.SUBMITTED, ActivitySubmissionStatus.UNDER_REVIEW, ActivitySubmissionStatus.GRADED);
    private final ActivitySubmissionRepository submissions;

    public JourneyCompletionPolicy(ActivitySubmissionRepository submissions) {
        this.submissions = submissions;
    }

    /** A redeemed Journey alone grants no enrollment-based activity evidence. */
    public Map<UUID, Instant> automatic(Enrollment enrollment, Collection<JourneyStage> stages) {
        if (enrollment == null) return Map.of();
        var eligible = stages.stream().filter(stage -> stage.getCompletionRule() != JourneyCompletionRule.MANUAL
                && stage.getActivity() != null
                && stage.getJourney().getClassroom().getId().equals(enrollment.getClassroom().getId())).toList();
        if (eligible.isEmpty()) return Map.of();
        var ids = eligible.stream().map(stage -> stage.getActivity().getId()).collect(java.util.stream.Collectors.toSet());
        Map<UUID, ActivitySubmissionRepository.JourneyEvidence> delivered = new HashMap<>();
        Map<UUID, ActivitySubmissionRepository.JourneyEvidence> graded = new HashMap<>();
        for (var row : submissions.findJourneyEvidence(enrollment.getId(), ids, DELIVERED)) {
            delivered.putIfAbsent(row.getActivityId(), row);
            if (row.getStatus() == ActivitySubmissionStatus.GRADED) graded.putIfAbsent(row.getActivityId(), row);
        }
        Map<UUID, Instant> result = new HashMap<>();
        for (var stage : eligible) {
            boolean requiresGrade = stage.getCompletionRule() == JourneyCompletionRule.ACTIVITY_GRADED;
            var row = (requiresGrade ? graded : delivered).get(stage.getActivity().getId());
            if (row == null) continue;
            // submittedAt is stable through review/grade; no dedicated gradedAt exists yet.
            Instant when = requiresGrade || row.getSubmittedAt() == null ? row.getUpdatedAt() : row.getSubmittedAt();
            if (when != null) result.put(stage.getId(), when);
        }
        return Map.copyOf(result);
    }

    public Instant completedAt(JourneyStage stage, Instant manual, Map<UUID, Instant> automatic) {
        return stage.getCompletionRule() == JourneyCompletionRule.MANUAL ? manual : automatic.get(stage.getId());
    }
}
