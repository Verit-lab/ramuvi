package br.com.arenadev.submission;

import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

/** Explicit, idempotent recovery of legacy ungraded attempts; never changes an existing assessment. */
@Service
public class ObjectiveBatchService {
    private final ActivityRepository activities;
    private final ActivitySubmissionRepository submissions;
    private final ObjectiveGradingService grading;

    public ObjectiveBatchService(ActivityRepository activities, ActivitySubmissionRepository submissions, ObjectiveGradingService grading) {
        this.activities = activities;
        this.submissions = submissions;
        this.grading = grading;
    }

    @Transactional
    public Result prepare(UUID activityId) {
        if (!activities.existsById(activityId)) throw new ResourceNotFoundException("Atividade não encontrada.");
        int prepared = 0, completed = 0, preserved = 0;
        var ids = submissions.findPendingInternalIds(activityId);
        Instant now = Instant.now();
        for (UUID id : ids) {
            var submission = submissions.findLocked(id).orElseThrow();
            if (grading.prepareAssessment(submission, now)) {
                prepared++;
                if (submission.getStatus() == ActivitySubmissionStatus.GRADED) completed++;
            } else preserved++;
        }
        return new Result(prepared, completed, preserved);
    }

    public record Result(int prepared, int completed, int preserved) {}
}
