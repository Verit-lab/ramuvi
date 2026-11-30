package br.com.arenadev.activity;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.shared.ResourceNotFoundException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.Instant;
import java.util.*;

@Service
public class ActivityService {
    private final ActivityRepository activityRepository;
    private final ClassroomRepository classroomRepository;
    private final JsonMapper objectMapper;

    public ActivityService(ActivityRepository activityRepository, ClassroomRepository classroomRepository, JsonMapper objectMapper) {
        this.activityRepository = activityRepository;
        this.classroomRepository = classroomRepository;
            this.objectMapper = objectMapper;
}

    @Transactional(readOnly = true)
    public List<ActivityView> list(UUID classroomId) {
        requireClassroom(classroomId);
        return toViews(activityRepository.findByClassroomIdOrderByUpdatedAtDesc(classroomId));
    }

    /** Batch for the teacher dashboard; keeps the same activity/quiz projection as the detail API. */
    @Transactional(readOnly = true)
    public List<ActivityView> listAll() {
        return toViews(activityRepository.findAllWithQuestions());
    }

    @Transactional(readOnly = true)
    public ActivityView get(UUID id) {
        return toView(requireActivity(id));
    }

    @Transactional
    public ActivityView create(ActivityInput input) {
        validateInput(input);
        Classroom classroom = requireClassroom(input.classroomId());
        Activity activity = new Activity(classroom, input.title().trim());
        apply(activity, input);
        boolean options = Boolean.TRUE.equals(input.individualOptionOrder());
        boolean questions = Boolean.TRUE.equals(input.individualQuestionOrder());
        validateIndividualOrder(options, questions);
        activity.configureIndividualOrder(options, questions);
        activity.configureTimeLimit(normalizeLimit(input.timeLimitMinutes()));
        applyQuestions(activity, input.questions());
        return toView(activityRepository.save(activity));
    }

    @Transactional
    public ActivityView update(UUID id, ActivityInput input) {
        validateInput(input);
        Activity activity = activityRepository.findLocked(id).orElseThrow(() -> new ResourceNotFoundException("Atividade não encontrada."));
        if (!activity.getClassroom().getId().equals(input.classroomId())) {
            throw new IllegalArgumentException("A atividade não pode ser movida para outra turma. Use a cópia entre turmas.");
        }
        boolean options = input.individualOptionOrder() == null ? activity.isIndividualOptionOrder() : input.individualOptionOrder();
        boolean questions = input.individualQuestionOrder() == null ? activity.isIndividualQuestionOrder() : input.individualQuestionOrder();
        validateIndividualOrder(options, questions);
        boolean orderChanged = options != activity.isIndividualOptionOrder() || questions != activity.isIndividualQuestionOrder();
        if (orderChanged && activityRepository.hasLockedQuestions(activity.getId())) {
            throw new IllegalStateException("A ordem individual não pode mudar depois que um aluno iniciou a atividade.");
        }
        Integer limit = input.timeLimitMinutes() == null ? activity.getTimeLimitMinutes() : normalizeLimit(input.timeLimitMinutes());
        if (!Objects.equals(limit, activity.getTimeLimitMinutes()) && activityRepository.hasLockedQuestions(activity.getId())) {
            throw new IllegalStateException("O tempo da atividade não pode mudar depois que um aluno iniciou a tentativa.");
        }
        // Question IDs and their answer keys are referenced by existing submissions.
        // Until per-attempt immutable snapshots exist, only metadata can be revised safely.
        if (activityRepository.hasLockedQuestions(activity.getId()) && !sameQuestions(activity, input.questions())) {
            throw new IllegalStateException("Esta atividade já possui tentativas. Questões e gabaritos não podem ser alterados sem versionamento das tentativas; revise apenas os dados gerais.");
        }
        apply(activity, input);
        activity.configureIndividualOrder(options, questions);
        activity.configureTimeLimit(limit);
        if (!activityRepository.hasLockedQuestions(activity.getId())) applyQuestions(activity, input.questions());
        return toView(activity);
    }

    @Transactional
    public ActivityView copy(UUID id, UUID destinationClassroomId) {
        Activity source = requireActivity(id);
        Classroom destination = requireClassroom(destinationClassroomId);
        Activity copy = new Activity(destination, source.getTitle());
        copy.update(
                source.getTitle(), source.getTopic(), source.getPoints(), source.getOnTimeBonus(),
                source.getResourceKind(), source.getResourcePlatform(), source.getResourceUrl()
        );
        copy.configureIndividualOrder(source.isIndividualOptionOrder(), source.isIndividualQuestionOrder());
        copy.configureTimeLimit(source.getTimeLimitMinutes());
        copy.markCopiedFrom(source);

        Map<UUID, ActivityQuestion> copiedQuestions = new HashMap<>();
        int position = 0;
        for (ActivityQuestion sourceQuestion : source.getQuestions()) {
            ActivityQuestion question = cloneQuestion(sourceQuestion, position++);
            copy.addQuestion(question);
            copiedQuestions.put(sourceQuestion.getId(), question);
        }

        int stepPosition = 0;
        for (ActivityStep sourceStep : source.getSteps()) {
            ActivityQuestion copiedQuestion = sourceStep.getQuestion() == null
                    ? null
                    : copiedQuestions.get(sourceStep.getQuestion().getId());
            copy.addStep(cloneStep(sourceStep, stepPosition++, copiedQuestion));
        }

        return toView(activityRepository.save(copy));
    }

    private void apply(Activity activity, ActivityInput input) {
        ActivityResourceKind kind = input.resource() == null || input.resource().kind() == null
                ? ActivityResourceKind.INTERNAL
                : input.resource().kind();
        String platform = kind == ActivityResourceKind.EXTERNAL && input.resource() != null
                ? clean(input.resource().platform()) : null;
        String url = kind == ActivityResourceKind.EXTERNAL && input.resource() != null
                ? clean(input.resource().url()) : null;
        if (url != null) validateUrl(url);
        activity.update(
                input.title().trim(), clean(input.topic()), input.points(), input.onTimeBonus(),
                kind, platform, url
        );
    }

    private void applyQuestions(Activity activity, List<QuestionInput> inputs) {
        List<QuestionInput> safeInputs = inputs == null ? List.of() : inputs;
        Map<UUID, ActivityQuestion> existing = new HashMap<>();
        for (ActivityQuestion question : activity.getQuestions()) existing.put(question.getId(), question);
        Set<UUID> usedExisting = new HashSet<>();

        for (int position = 0; position < safeInputs.size(); position++) {
            QuestionInput input = safeInputs.get(position);
            validateQuestion(input, position + 1);
            UUID requestedId = parseUuid(input.id());
            ActivityQuestion question = requestedId == null ? null : existing.get(requestedId);
            if (question == null) {
                question = new ActivityQuestion(input.type(), input.statement().trim(), input.difficulty(), input.points(), position);
                activity.addQuestion(question);
            } else {
                usedExisting.add(question.getId());
            }
            question.update(
                    input.type(), input.statement().trim(), input.difficulty(), input.points(), position,
                    writeJson(input.options()), writeJson(input.answer()), clean(input.expectedAnswer()),
                    clean(input.explanation()), input.code(), clean(input.language()), clean(input.expectedOutcome()),
                    writeJson(input.evaluationCriteria())
            );
        }

        List<ActivityQuestion> stale = activity.getQuestions().stream()
                .filter(question -> question.getId() != null && existing.containsKey(question.getId()) && !usedExisting.contains(question.getId()))
                .toList();
        stale.forEach(activity::removeQuestion);
    }

    private boolean sameQuestions(Activity activity, List<QuestionInput> inputs) {
        List<QuestionInput> requested = inputs == null ? List.of() : inputs;
        List<ActivityQuestion> current = activity.getQuestions();
        if (requested.size() != current.size()) return false;
        for (int i = 0; i < requested.size(); i++) {
            QuestionInput input = requested.get(i);
            ActivityQuestion question = current.get(i);
            if (input == null || !Objects.equals(input.id(), question.getId().toString())
                    || input.type() != question.getType()
                    || !Objects.equals(input.statement() == null ? null : input.statement().trim(), question.getStatement())
                    || input.difficulty() != question.getDifficulty() || input.points() != question.getPoints()
                    || !Objects.equals(writeJson(input.options()), question.getOptionsJson())
                    || !Objects.equals(writeJson(input.answer()), question.getAnswerJson())
                    || !Objects.equals(clean(input.expectedAnswer()), question.getExpectedAnswer())
                    || !Objects.equals(clean(input.explanation()), question.getExplanation())
                    || !Objects.equals(input.code(), question.getCode())
                    || !Objects.equals(clean(input.language()), question.getLanguage())
                    || !Objects.equals(clean(input.expectedOutcome()), question.getExpectedOutcome())
                    || !Objects.equals(writeJson(input.evaluationCriteria()), question.getEvaluationCriteriaJson())) {
                return false;
            }
        }
        return true;
    }

    private ActivityQuestion cloneQuestion(ActivityQuestion source, int position) {
        ActivityQuestion copy = new ActivityQuestion(source.getType(), source.getStatement(), source.getDifficulty(), source.getPoints(), position);
        copy.update(
                source.getType(), source.getStatement(), source.getDifficulty(), source.getPoints(), position,
                source.getOptionsJson(), source.getAnswerJson(), source.getExpectedAnswer(), source.getExplanation(),
                source.getCode(), source.getLanguage(), source.getExpectedOutcome(), source.getEvaluationCriteriaJson()
        );
        return copy;
    }

    private ActivityStep cloneStep(ActivityStep source, int position, ActivityQuestion copiedQuestion) {
        ActivityStep copy = new ActivityStep(source.getType(), position);
        copy.update(
                source.getType(),
                position,
                source.getTitle(),
                source.getInstructions(),
                copiedQuestion,
                source.getSlideContent(),
                source.getWordCloudPrompt(),
                source.getWordCloudMaxWords(),
                source.getWordCloudLiveReveal(),
                source.getPollPrompt(),
                source.getPollOptionsJson(),
                source.getPollLiveResults()
        );
        return copy;
    }

    private void validateInput(ActivityInput input) {
        if (input == null || input.classroomId() == null) throw new IllegalArgumentException("Turma é obrigatória.");
        if (input.title() == null || input.title().isBlank()) throw new IllegalArgumentException("Título da atividade é obrigatório.");
        if (input.points() < 0 || input.onTimeBonus() < 0) throw new IllegalArgumentException("XP e bônus não podem ser negativos.");
    }

    private static Integer normalizeLimit(Integer minutes) {
        if (minutes == null || minutes == 0) return null;
        if (minutes < 1 || minutes > 480) {
            throw new IllegalArgumentException("O tempo da atividade deve estar entre 1 e 480 minutos, ou 0 para sem limite.");
        }
        return minutes;
    }

    private static void validateIndividualOrder(boolean options, boolean questions) {
        if (questions && !options) {
            throw new IllegalArgumentException("Embaralhar as questões exige embaralhar as alternativas.");
        }
    }

    private void validateQuestion(QuestionInput input, int position) {
        if (input == null || input.type() == null || input.difficulty() == null || input.statement() == null || input.statement().isBlank()) {
            throw new IllegalArgumentException("Questão " + position + " possui campos obrigatórios ausentes.");
        }
        if (input.points() < 0) throw new IllegalArgumentException("Questão " + position + ": points não pode ser negativo.");
        if (input.type() == QuestionType.MULTIPLE_CHOICE) {
            if (input.options() == null || input.options().size() != 4) {
                throw new IllegalArgumentException("Questão " + position + ": múltipla escolha deve ter exatamente 4 alternativas.");
            }
            Set<String> ids = new HashSet<>();
            for (QuestionOptionInput option : input.options()) {
                if (option == null || option.id() == null || option.id().isBlank() || option.text() == null || option.text().isBlank() || !ids.add(option.id())) {
                    throw new IllegalArgumentException("Questão " + position + ": alternativas inválidas ou duplicadas.");
                }
            }
            String answer = input.answer() instanceof String value ? value : null;
            if (answer == null || !ids.contains(answer)) throw new IllegalArgumentException("Questão " + position + ": resposta deve apontar para uma alternativa válida.");
        }
        if (input.type() == QuestionType.TRUE_FALSE && !(input.answer() instanceof Boolean)) {
            throw new IllegalArgumentException("Questão " + position + ": verdadeiro/falso deve possuir resposta booleana.");
        }
    }

    private Classroom requireClassroom(UUID id) {
        return classroomRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Turma não encontrada."));
    }

    private Activity requireActivity(UUID id) {
        return activityRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Atividade não encontrada."));
    }

    private void validateUrl(String value) {
        try {
            URI uri = URI.create(value);
            if (uri.getScheme() == null || !(uri.getScheme().equalsIgnoreCase("http") || uri.getScheme().equalsIgnoreCase("https"))) throw new IllegalArgumentException();
        } catch (Exception ex) {
            throw new IllegalArgumentException("URL externa inválida.");
        }
    }

    private String writeJson(Object value) {
        if (value == null) return null;
        try { return objectMapper.writeValueAsString(value); }
        catch (RuntimeException ex) { throw new IllegalArgumentException("Conteúdo da questão não pôde ser serializado."); }
    }

    private <T> T readJson(String value, TypeReference<T> type, T fallback) {
        if (value == null || value.isBlank()) return fallback;
        try { return objectMapper.readValue(value, type); }
        catch (RuntimeException ex) { return fallback; }
    }

    private Object readAnswer(String value) {
        if (value == null || value.isBlank()) return null;
        try { return objectMapper.readValue(value, Object.class); }
        catch (RuntimeException ex) { return null; }
    }

    private List<ActivityView> toViews(List<Activity> activities) {
        if (activities.isEmpty()) return List.of();
        Set<UUID> locked = new HashSet<>(activityRepository.findIdsWithLockedQuestions(
                activities.stream().map(Activity::getId).toList()
        ));
        return activities.stream().map(activity -> toView(activity, locked.contains(activity.getId()))).toList();
    }

    private ActivityView toView(Activity activity) {
        return toView(activity, activity.getId() != null && activityRepository.hasLockedQuestions(activity.getId()));
    }

    private ActivityView toView(Activity activity, boolean orderLocked) {
        List<QuestionView> questions = activity.getQuestions().stream().map(question -> new QuestionView(
                question.getId().toString(), question.getType(), question.getStatement(), question.getDifficulty(), question.getPoints(),
                readJson(question.getOptionsJson(), new TypeReference<List<QuestionOptionView>>() {}, null),
                readAnswer(question.getAnswerJson()), question.getExpectedAnswer(), question.getExplanation(), question.getCode(),
                question.getLanguage(), question.getExpectedOutcome(),
                readJson(question.getEvaluationCriteriaJson(), new TypeReference<List<String>>() {}, null),
                question.getKeyRevision(), question.isIndividuallyAnnulled()
        )).toList();
        return new ActivityView(
                activity.getId(), activity.getClassroom().getId(), activity.getTitle(), activity.getTopic(), activity.getPoints(),
                activity.getOnTimeBonus(), new ResourceView(activity.getResourceKind(), activity.getResourcePlatform(), activity.getResourceUrl()),
                questions, activity.getCreatedAt(), activity.getUpdatedAt(), activity.getCopiedFromActivityId(), activity.getCopiedFromClassroomId(),
                activity.isIndividualOptionOrder(), activity.isIndividualQuestionOrder(), orderLocked,
                activity.getTimeLimitMinutes()
        );
    }

    private static UUID parseUuid(String value) {
        if (value == null || value.isBlank()) return null;
        try { return UUID.fromString(value); } catch (IllegalArgumentException ex) { return null; }
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /**
     * individualOptionOrder e individualQuestionOrder: null na criação vale
     * false; na edição mantém o valor atual.
     */
    public record ActivityInput(
            UUID classroomId, String title, String topic, int points, int onTimeBonus,
            ResourceInput resource, List<QuestionInput> questions,
            Boolean individualOptionOrder, Boolean individualQuestionOrder,
            Integer timeLimitMinutes
    ) {
        public ActivityInput(UUID classroomId, String title, String topic, int points, int onTimeBonus,
                             ResourceInput resource, List<QuestionInput> questions,
                             Boolean individualOptionOrder, Boolean individualQuestionOrder) {
            this(classroomId, title, topic, points, onTimeBonus, resource, questions,
                    individualOptionOrder, individualQuestionOrder, null);
        }
        public ActivityInput(
                UUID classroomId, String title, String topic, int points, int onTimeBonus,
                ResourceInput resource, List<QuestionInput> questions
        ) {
            this(classroomId, title, topic, points, onTimeBonus, resource, questions, null, null, null);
        }
    }
    public record ResourceInput(ActivityResourceKind kind, String platform, String url) {}
    public record QuestionInput(
            String id, QuestionType type, String statement, QuestionDifficulty difficulty, int points,
            List<QuestionOptionInput> options, Object answer, String expectedAnswer, String explanation,
            String code, String language, String expectedOutcome, List<String> evaluationCriteria
    ) {}
    public record QuestionOptionInput(String id, String text) {}
    public record CopyInput(UUID destinationClassroomId) {}

    public record ActivityView(
            UUID id, UUID classroomId, String title, String topic, int points, int onTimeBonus,
            ResourceView resource, List<QuestionView> questions, Instant createdAt, Instant updatedAt,
            UUID copiedFromActivityId, UUID copiedFromClassroomId,
            boolean individualOptionOrder, boolean individualQuestionOrder, boolean orderLocked,
            Integer timeLimitMinutes
    ) {}
    public record ResourceView(ActivityResourceKind kind, String platform, String url) {}
    public record QuestionView(
            String id, QuestionType type, String statement, QuestionDifficulty difficulty, int points,
            List<QuestionOptionView> options, Object answer, String expectedAnswer, String explanation,
            String code, String language, String expectedOutcome, List<String> evaluationCriteria,
            int keyRevision, boolean individuallyAnnulled
    ) {}
    public record QuestionOptionView(String id, String text) {}
}
