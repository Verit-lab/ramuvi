package br.com.arenadev.submission;

import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.time.Instant;

/** Shared student projection. Drafts, teacher notes and individual criteria never leave this boundary. */
@Service
public class PublishedSubmissionFeedback {
    private final AssessmentCriterionRepository criteria;

    public PublishedSubmissionFeedback(AssessmentCriterionRepository criteria) {
        this.criteria = criteria;
    }

    public View view(ActivitySubmission submission, SubmissionAssessment assessment) {
        if (submission == null || assessment == null || assessment.getFeedbackPublishedAt() == null
                || (submission.getStatus() != ActivitySubmissionStatus.GRADED
                && submission.getStatus() != ActivitySubmissionStatus.RETURNED)) {
            return new View(null, null, null);
        }
        var rows = criteria.findByAssessmentIdOrderByPositionAsc(assessment.getId());
        Score score = rows.isEmpty() || rows.stream().anyMatch(c -> c.getAwardedPoints() == null)
                ? null : new Score(
                rows.stream().map(AssessmentCriterion::getAwardedPoints).reduce(BigDecimal.ZERO, BigDecimal::add),
                rows.stream().map(AssessmentCriterion::getMaxPoints).reduce(BigDecimal.ZERO, BigDecimal::add),
                assessment.getScoreRevisedAt());
        return new View(assessment.getPublishedFeedback(), assessment.getFeedbackPublishedAt(), score);
    }

    public record Score(BigDecimal awardedPoints, BigDecimal maxPoints, Instant revisedAt) {}
    public record View(String publishedFeedback, Instant feedbackPublishedAt, Score publishedScore) {}
}
