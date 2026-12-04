package br.com.arenadev.submission;

import br.com.arenadev.activity.ActivityQuestion;
import br.com.arenadev.activity.ActivityQuestionRepository;
import br.com.arenadev.activity.QuestionType;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.*;

/** Grades immutable question keys against persisted responses, never against browser option positions. */
@Service
public class ObjectiveGradingService {
    private final ActivityQuestionRepository questions;
    private final SubmissionItemRepository items;
    private final ActivityRubricCriterionRepository rubrics;
    private final SubmissionAssessmentRepository assessments;
    private final AssessmentCriterionRepository criteria;
    private final JsonMapper json;

    public ObjectiveGradingService(ActivityQuestionRepository questions, SubmissionItemRepository items,
                                   ActivityRubricCriterionRepository rubrics, SubmissionAssessmentRepository assessments,
                                   AssessmentCriterionRepository criteria, JsonMapper json) {
        this.questions = questions;
        this.items = items;
        this.rubrics = rubrics;
        this.assessments = assessments;
        this.criteria = criteria;
        this.json = json;
    }

    public Result evaluate(ActivitySubmission submission) {
        return evaluate(submission, null, null, false);
    }

    Result evaluate(ActivitySubmission submission, UUID revisedQuestion, Object revisedKey, boolean annulled) {
        if (submission.getSource() != SubmissionSource.ARENA) return new Result(List.of(), 0, 0, 0, false);
        List<ActivityQuestion> source = questions.findByActivityIdOrderByPositionAsc(submission.getActivity().getId());
        List<SubmissionItem> responses = items.findBySubmissionIdOrderByPositionAscCreatedAtAsc(submission.getId());
        Map<UUID, SubmissionItem> byQuestion = new HashMap<>();
        boolean complementary = false;
        for (SubmissionItem item : responses) {
            if (item.getQuestion() == null) complementary = true;
            else byQuestion.put(item.getQuestion().getId(), item);
        }
        List<QuestionResult> results = new ArrayList<>();
        int pending = 0;
        for (ActivityQuestion question : source) {
            if (question.getType() != QuestionType.MULTIPLE_CHOICE && question.getType() != QuestionType.TRUE_FALSE) {
                pending++;
                continue;
            }
            boolean revised = question.getId().equals(revisedQuestion);
            Object key = revised ? revisedKey : parse(question.getAnswerJson());
            boolean creditAll = revised ? annulled : question.isIndividuallyAnnulled();
            SubmissionItem item = byQuestion.get(question.getId());
            Object raw = item == null ? null : parse(item.getContentJson());
            Object value = raw instanceof Map<?, ?> map ? map.get("value") : raw;
            if (value instanceof String text && text.isBlank()) value = null;
            Status status;
            if (creditAll) status = Status.ANNULLED;
            else if (question.getType() == QuestionType.TRUE_FALSE && key instanceof Boolean) {
                if (value instanceof String text) {
                    // The old text field admitted explanations; recognize only unambiguous tokens.
                    value = switch (text.strip().toLowerCase(Locale.ROOT)) {
                        case "true", "verdadeiro" -> Boolean.TRUE;
                        case "false", "falso" -> Boolean.FALSE;
                        default -> text;
                    };
                }
                status = value == null ? Status.UNANSWERED : value instanceof Boolean
                        ? (key.equals(value) ? Status.CORRECT : Status.INCORRECT) : Status.MANUAL_REVIEW;
            } else if (question.getType() == QuestionType.MULTIPLE_CHOICE && key instanceof String) {
                status = value == null ? Status.UNANSWERED : value instanceof String
                        ? (key.equals(value) ? Status.CORRECT : Status.INCORRECT) : Status.MANUAL_REVIEW;
            } else status = Status.MANUAL_REVIEW;
            if (status == Status.MANUAL_REVIEW) pending++;
            results.add(new QuestionResult(question.getId(), status,
                    status == Status.MANUAL_REVIEW ? null : (status == Status.CORRECT || status == Status.ANNULLED) ? question.getPoints() : 0,
                    question.getPoints()));
        }
        return new Result(List.copyOf(results), results.stream().filter(r -> r.awardedPoints() != null).mapToLong(QuestionResult::awardedPoints).sum(),
                results.stream().filter(r -> r.awardedPoints() != null).mapToLong(QuestionResult::maxPoints).sum(),
                pending, complementary);
    }

    /**
     * Called under the submission row lock. A teacher-defined rubric retains its original
     * meaning; never add question points to it implicitly. Old ungraded attempts can be
     * materialized on first review without replacing existing criteria.
     */
    public boolean prepareAssessment(ActivitySubmission submission, Instant when) {
        return prepareAssessment(submission, when, false);
    }

    /** New normal/deadline finalization: seal a configured rubric in the same transaction.
     * No rubric remains a supported legacy/manual workflow. Never infer a historical rubric.
     */
    public void prepareFinalizedAssessment(ActivitySubmission submission, Instant when) {
        prepareAssessment(submission, when, true);
    }

    private boolean prepareAssessment(ActivitySubmission submission, Instant when, boolean sealRubric) {
        if (submission.getSource() != SubmissionSource.ARENA
                || (submission.getStatus() != ActivitySubmissionStatus.SUBMITTED
                && submission.getStatus() != ActivitySubmissionStatus.UNDER_REVIEW)) return false;
        UUID activityId = submission.getActivity().getId();
        List<ActivityRubricCriterion> configured = rubrics.findByActivityIdAndActiveTrueOrderByPositionAsc(activityId);
        if (!configured.isEmpty()) {
            if (sealRubric) {
                SubmissionAssessment assessment = assessments.findBySubmissionId(submission.getId())
                        .orElseGet(() -> assessments.save(new SubmissionAssessment(submission)));
                if (criteria.findByAssessmentIdOrderByPositionAsc(assessment.getId()).isEmpty()) {
                    for (var criterion : configured) criteria.save(new AssessmentCriterion(assessment, criterion));
                }
            }
            // Explicit rubric is not objective recovery or automatic grading.
            return false;
        }
        Result result = evaluate(submission);
        if (result.questions().isEmpty() || result.complementary()) return false;
        List<ActivityQuestion> source = questions.findByActivityIdOrderByPositionAsc(activityId);
        // Historical imports could use points beyond the existing rubric's NUMERIC(8,2) contract.
        // Preserve their manual workflow instead of failing to submit.
        if (source.stream().anyMatch(q -> q.getPoints() > 999999) || source.stream().noneMatch(q -> q.getPoints() > 0)) return false;
        SubmissionAssessment assessment = assessments.findBySubmissionId(submission.getId())
                .orElseGet(() -> assessments.save(new SubmissionAssessment(submission)));
        if (!criteria.findByAssessmentIdOrderByPositionAsc(assessment.getId()).isEmpty()) return false;
        Map<UUID, QuestionResult> byId = new HashMap<>();
        result.questions().forEach(row -> byId.put(row.questionId(), row));
        for (ActivityQuestion question : source) {
            if (question.getPoints() <= 0) continue;
            QuestionResult row = byId.get(question.getId());
            criteria.save(new AssessmentCriterion(assessment, question, row == null ? null : row.awardedPoints()));
        }
        if (result.pendingQuestions() == 0) {
            if (submission.getStatus() == ActivitySubmissionStatus.SUBMITTED) submission.beginReview(when);
            submission.grade(when);
        }
        return true;
    }

    private Object parse(String value) {
        if (value == null || value.isBlank()) return null;
        try { return json.readValue(value, Object.class); }
        catch (RuntimeException ignored) { return value; }
    }

    public enum Status { CORRECT, INCORRECT, UNANSWERED, MANUAL_REVIEW, ANNULLED }
    public record QuestionResult(UUID questionId, Status status, Integer awardedPoints, int maxPoints) {}
    public record Result(List<QuestionResult> questions, long awardedPoints, long maxPoints, int pendingQuestions, boolean complementary) {}
}
