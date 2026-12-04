package br.com.arenadev.submission;

import br.com.arenadev.activity.Activity;
import br.com.arenadev.activity.ActivityQuestion;
import br.com.arenadev.activity.ActivityQuestionRepository;
import br.com.arenadev.activity.QuestionType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Shared participant view of an activity and one attempt, and the reverse conversion of its
 * opaque answers. Never expires or modifies anything; the caller authorizes the attempt's owner.
 */
@Service
public class ParticipantActivityProjection {

    private final ActivityQuestionRepository questionRepository;
    private final SubmissionItemService itemService;
    private final SubmissionAssessmentRepository assessmentRepository;
    private final PublishedSubmissionFeedback publishedFeedback;
    private final OptionIdCipher optionIds;
    private final JsonMapper json;

    public ParticipantActivityProjection(
            ActivityQuestionRepository questionRepository,
            SubmissionItemService itemService,
            SubmissionAssessmentRepository assessmentRepository,
            PublishedSubmissionFeedback publishedFeedback,
            OptionIdCipher optionIds,
            JsonMapper json
    ) {
        this.questionRepository = questionRepository;
        this.itemService = itemService;
        this.assessmentRepository = assessmentRepository;
        this.publishedFeedback = publishedFeedback;
        this.optionIds = optionIds;
        this.json = json;
    }

    /** {@code submission} may be null (not started). */
    public ActivityCard project(Activity activity, ActivitySubmission submission) {
        if (submission != null && !submission.getActivity().getId().equals(activity.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Entrega não encontrada para esta atividade.");
        }

        List<ActivityQuestion> questions = questionRepository.findByActivityIdOrderByPositionAsc(activity.getId());
        Map<UUID, ActivityQuestion> questionById = new LinkedHashMap<>();
        for (ActivityQuestion question : questions) questionById.put(question.getId(), question);

        UUID attemptId = submission == null ? null : submission.getId();
        List<SubmissionItemView> items = submission == null
                ? List.of()
                : itemService.list(activity.getId(), submission.getId()).stream()
                        .map(item -> item(item, questionById, attemptId))
                        .toList();

        SubmissionAssessment assessment = submission == null
                ? null
                : assessmentRepository.findBySubmissionId(submission.getId()).orElse(null);

        var feedback = publishedFeedback.view(submission, assessment);
        return new ActivityCard(
                activity.getId(),
                activity.getTitle(),
                activity.getTopic(),
                activity.getPoints(),
                activity.getOnTimeBonus(),
                participantQuestions(activity, questions, submission),
                submission == null ? null : submission.getId(),
                submission == null ? "NOT_STARTED" : submission.getStatus().name(),
                submission == null ? null : submission.getStartedAt(),
                submission == null ? null : submission.getSubmittedAt(),
                activity.getUpdatedAt(),
                items,
                feedback.publishedFeedback(),
                feedback.feedbackPublishedAt(),
                feedback.publishedScore(),
                activity.getTimeLimitMinutes(),
                submission == null ? null : submission.getDeadlineAt(),
                Instant.now()
        );
    }

    /**
     * Em questão com alternativas, o participante responde com o id opaco da
     * tentativa; o que se grava é o id original. Valor vazio limpa a resposta.
     */
    public SubmissionItemService.SaveItem toCommand(UUID activityId, UUID submissionId, SaveItemRequest request) {
        return new SubmissionItemService.SaveItem(
                request.kind(), request.questionId(), request.position(),
                originalContent(activityId, submissionId, request)
        );
    }

    /**
     * Alternativas só seguem depois de iniciada a tentativa, e com ids opacos
     * dela; o runner chama start antes de abrir a atividade.
     */
    /** Com ordem individual, a tentativa vê questões e alternativas numa ordem própria e estável. */
    private List<QuestionView> participantQuestions(
            Activity activity, List<ActivityQuestion> questions, ActivitySubmission submission
    ) {
        if (submission == null) return questions.stream().map(question -> question(question, null, false)).toList();
        UUID submissionId = submission.getId();
        List<ActivityQuestion> ordered = activity.isIndividualQuestionOrder()
                ? IndividualOrder.shuffle(questions, IndividualOrder.questionSeed(submissionId))
                : questions;
        return ordered.stream()
                .map(question -> question(question, submissionId, activity.isIndividualOptionOrder()))
                .toList();
    }

    private QuestionView question(ActivityQuestion q, UUID submissionId, boolean individualOptionOrder) {
        List<Map<String, Object>> options = null;
        if (submissionId != null) {
            List<OptionView> source = individualOptionOrder && q.getType() == QuestionType.MULTIPLE_CHOICE
                    ? IndividualOrder.shuffle(options(q), IndividualOrder.optionSeed(submissionId, q.getId()))
                    : options(q);
            options = source.stream()
                    .map(option -> {
                        Map<String, Object> view = new LinkedHashMap<>();
                        view.put("id", optionIds.opaque(submissionId, q.getId(), option.id()));
                        view.put("text", option.text());
                        return view;
                    })
                    .toList();
        }
        return new QuestionView(
                q.getId(),
                q.getType().name(),
                q.getStatement(),
                q.getPoints(),
                q.getPosition(),
                options == null || options.isEmpty() ? null : options,
                q.getCode(),
                q.getLanguage()
        );
    }

    private SubmissionItemView item(SubmissionItem item, Map<UUID, ActivityQuestion> questionById, UUID submissionId) {
        Object content = readJson(item.getContentJson());
        UUID questionId = item.getQuestion() == null ? null : item.getQuestion().getId();
        ActivityQuestion question = questionId == null ? null : questionById.get(questionId);
        if (question != null && content instanceof Map<?, ?> map && (map.get("value") instanceof String || (question.getType() == QuestionType.TRUE_FALSE && map.get("value") instanceof Boolean))) {
            String value = String.valueOf(map.get("value"));
            boolean isOption = options(question).stream().anyMatch(option -> option.id().equals(value));
            if (isOption) {
                Map<Object, Object> opaque = new LinkedHashMap<>(map);
                opaque.put("value", optionIds.opaque(submissionId, question.getId(), value));
                content = opaque;
            }
        }
        return new SubmissionItemView(
                item.getId(),
                item.getKind(),
                questionId,
                item.getPosition(),
                content,
                item.getUpdatedAt()
        );
    }

    private Object originalContent(UUID activityId, UUID submissionId, SaveItemRequest request) {
        if (request.kind() != SubmissionItemKind.QUESTION_RESPONSE || request.questionId() == null) {
            return request.content();
        }
        ActivityQuestion question = questionRepository.findById(request.questionId())
                .filter(found -> found.getActivity().getId().equals(activityId))
                .orElse(null);
        if (question == null) return request.content();
        List<OptionView> options = options(question);
        if (options.isEmpty()) return request.content();

        if (!(request.content() instanceof Map<?, ?> map) || !(map.get("value") instanceof String value)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Resposta inválida para esta questão.");
        }
        if (value.isEmpty()) return request.content();
        String original = optionIds.original(
                        submissionId, question.getId(), options.stream().map(OptionView::id).toList(), value)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Alternativa não pertence a esta questão."));
        Map<Object, Object> content = new LinkedHashMap<>(map);
        content.put("value", question.getType() == QuestionType.TRUE_FALSE ? Boolean.valueOf(original) : original);
        return content;
    }

    private List<OptionView> options(ActivityQuestion question) {
        if (question.getType() == QuestionType.TRUE_FALSE) {
            return List.of(new OptionView("true", "Verdadeiro"), new OptionView("false", "Falso"));
        }
        if (!(readJson(question.getOptionsJson()) instanceof List<?> raw)) return List.of();
        return raw.stream()
                .filter(Map.class::isInstance)
                .map(Map.class::cast)
                .filter(option -> option.get("id") != null)
                .map(option -> new OptionView(
                        String.valueOf(option.get("id")),
                        String.valueOf(Objects.requireNonNullElse(
                                option.get("text"), Objects.requireNonNullElse(option.get("label"), option.get("id"))))
                ))
                .toList();
    }

    private Object readJson(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return json.readValue(value, Object.class);
        } catch (RuntimeException error) {
            return value;
        }
    }

    private record OptionView(String id, String text) {}

    public record SaveItemRequest(SubmissionItemKind kind, UUID questionId, int position, Object content) {}

    public record ActivityCard(
            UUID id,
            String title,
            String topic,
            int points,
            int onTimeBonus,
            List<QuestionView> questions,
            UUID submissionId,
            String submissionStatus,
            Instant startedAt,
            Instant submittedAt,
            Instant activityUpdatedAt,
            List<SubmissionItemView> items,
            String publishedFeedback,
            Instant feedbackPublishedAt,
            PublishedSubmissionFeedback.Score publishedScore,
            Integer timeLimitMinutes,
            Instant deadlineAt,
            Instant serverNow
    ) {}

    public record QuestionView(
            UUID id,
            String type,
            String statement,
            int points,
            int position,
            Object options,
            String code,
            String language
    ) {}

    public record SubmissionItemView(
            UUID id,
            SubmissionItemKind kind,
            UUID questionId,
            int position,
            Object content,
            Instant updatedAt
    ) {}
}
