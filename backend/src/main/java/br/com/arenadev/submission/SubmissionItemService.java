package br.com.arenadev.submission;

import br.com.arenadev.activity.ActivityQuestion;
import br.com.arenadev.activity.ActivityQuestionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class SubmissionItemService {

    private final ActivitySubmissionRepository submissionRepository;
    private final SubmissionItemRepository itemRepository;
    private final ActivityQuestionRepository questionRepository;
    private final SubmissionProcessEvidenceService processEvidenceService;
    private final JsonMapper json;
    private final SubmissionDeadlineService deadlineService;
    private final ObjectiveGradingService objectiveGrading;
    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    public SubmissionItemService(
            ActivitySubmissionRepository submissionRepository,
            SubmissionItemRepository itemRepository,
            ActivityQuestionRepository questionRepository,
            SubmissionProcessEvidenceService processEvidenceService,
            SubmissionDeadlineService deadlineService,
            ObjectiveGradingService objectiveGrading,
            JsonMapper json
    ) {
        this.submissionRepository = submissionRepository;
        this.itemRepository = itemRepository;
        this.questionRepository = questionRepository;
        this.processEvidenceService = processEvidenceService;
        this.deadlineService = deadlineService;
        this.objectiveGrading = objectiveGrading;
        this.json = json;
    }

    @Transactional
    public SubmissionItem saveItem(
            UUID activityId,
            UUID submissionId,
            UUID itemId,
            SaveItem command
    ) {
        expireInScope(activityId, submissionId);
        return saveLocked(getSubmissionLocked(activityId, submissionId), itemId, command);
    }

    /**
     * Internal core for a caller that already authorized the identity and holds its locks
     * in the current write transaction. Never finalizes an expired attempt: that is left
     * to the sweep or to a legacy entry point, outside the caller's locks. Not for HTTP use
     * without that authorization.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public SubmissionItem saveItemUnderAuthorization(
            UUID activityId,
            UUID enrollmentId,
            UUID submissionId,
            UUID itemId,
            SaveItem command
    ) {
        return saveLocked(getOwnedSubmissionLocked(activityId, enrollmentId, submissionId), itemId, command);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void deleteItemUnderAuthorization(
            UUID activityId,
            UUID enrollmentId,
            UUID submissionId,
            UUID itemId
    ) {
        deleteLocked(getOwnedSubmissionLocked(activityId, enrollmentId, submissionId), itemId);
    }

    /** A repeated submit is a 409 here; idempotent projection belongs to the future adapter. */
    @Transactional(propagation = Propagation.MANDATORY)
    public ActivitySubmission submitUnderAuthorization(
            UUID activityId,
            UUID enrollmentId,
            UUID submissionId
    ) {
        return submitLocked(getOwnedSubmissionLocked(activityId, enrollmentId, submissionId));
    }

    private SubmissionItem saveLocked(ActivitySubmission submission, UUID itemId, SaveItem command) {
        UUID submissionId = submission.getId();
        ensureEditable(submission);

        if (command.kind() == null) {
            throw badRequest("Informe o tipo do item.");
        }
        if (command.position() < 0) {
            throw badRequest("A posição do item não pode ser negativa.");
        }

        ActivityQuestion question = resolveQuestion(
                submission,
                command.kind(),
                command.questionId()
        );

        String contentJson = serializeContent(command.content());

        SubmissionItem item = itemRepository
                .findByIdAndSubmissionId(itemId, submissionId)
                .orElse(null);

        if (item == null && itemRepository.existsById(itemId)) {
            throw notFound("Item de entrega não encontrado.");
        }
        if (item == null && question != null) {
            item = itemRepository
                    .findBySubmissionIdAndQuestionId(submissionId, question.getId())
                    .orElse(null);
        }

        ensureEditable(submission); // The clock may have advanced during the lookups.

        if (item == null) {
            item = new SubmissionItem(
                    itemId,
                    submission,
                    command.kind(),
                    question,
                    command.position(),
                    contentJson
            );
            // A client-assigned id must INSERT, never merge into another attempt.
            // The PK constraint is the final guard against concurrent cross-attempt collisions.
            entityManager.persist(item);
        } else {
            UUID existingQuestionId = item.getQuestion() == null ? null : item.getQuestion().getId();
            UUID requestedQuestionId = question == null ? null : question.getId();
            if (!java.util.Objects.equals(existingQuestionId, requestedQuestionId)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "O item salvo pertence a outra questão ou entrega complementar. Atualize a atividade antes de tentar novamente.");
            }
            item.update(command.kind(), command.position(), contentJson);
        }

        // Flush within the same transaction; a duplicate id aborts the whole write.
        itemRepository.flush();
        SubmissionItem saved = item;
        processEvidenceService.recordItemSaved(submission, saved);
        return saved;
    }

    @Transactional
    public void deleteItem(
            UUID activityId,
            UUID submissionId,
            UUID itemId
    ) {
        expireInScope(activityId, submissionId);
        deleteLocked(getSubmissionLocked(activityId, submissionId), itemId);
    }

    private void deleteLocked(ActivitySubmission submission, UUID itemId) {
        ensureEditable(submission);

        SubmissionItem item = itemRepository
                .findByIdAndSubmissionId(itemId, submission.getId())
                .orElseThrow(() -> notFound("Item de entrega não encontrado."));

        ensureEditable(submission);
        itemRepository.delete(item);
    }

    @Transactional(readOnly = true)
    public List<SubmissionItem> list(
            UUID activityId,
            UUID submissionId
    ) {
        getSubmission(activityId, submissionId);
        return itemRepository.findBySubmissionIdOrderByPositionAscCreatedAtAsc(submissionId);
    }

    @Transactional
    public ActivitySubmission submit(
            UUID activityId,
            UUID submissionId
    ) {
        expireInScope(activityId, submissionId);
        ActivitySubmission submission = getSubmissionLocked(activityId, submissionId);
        if (!submission.isEditable() && submission.getDeadlineAt() != null &&
                submission.getDeadlineAt().equals(submission.getSubmittedAt())) {
            return submission; // Expired: only confirmed, saved responses were finalized.
        }
        return submitLocked(submission);
    }

    private ActivitySubmission submitLocked(ActivitySubmission submission) {
        // One reading for both check and timestamp: a manual submit never passes the deadline.
        Instant now = Instant.now();
        if (submission.isEditable() && submission.getDeadlineAt() != null
                && !now.isBefore(submission.getDeadlineAt())) {
            throw deadlineElapsed(); // Rollback; expiry finalizes at the deadline afterwards.
        }

        try {
            submission.submit(now);
            objectiveGrading.prepareFinalizedAssessment(submission, submission.getSubmittedAt());
        } catch (IllegalStateException error) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    error.getMessage()
            );
        }

        ActivitySubmission saved = submissionRepository.save(submission);
        processEvidenceService.recordSubmitted(saved);
        return saved;
    }

    /** Legacy entry points only: REQUIRES_NEW, so it must run before this transaction locks the attempt. */
    private void expireInScope(UUID activityId, UUID submissionId) {
        UUID owner = submissionRepository.findActivityIdOfAttempt(submissionId)
                .orElseThrow(() -> notFound("Entrega não encontrada."));
        if (!owner.equals(activityId)) throw notFound("Entrega não encontrada para esta atividade.");
        deadlineService.expireIfDue(submissionId);
    }

    private ActivitySubmission getOwnedSubmissionLocked(UUID activityId, UUID enrollmentId, UUID submissionId) {
        ActivitySubmission submission = getSubmissionLocked(activityId, submissionId);
        if (!submission.getEnrollment().getId().equals(enrollmentId)
                || submission.getSource() != SubmissionSource.ARENA) {
            throw notFound("Entrega não encontrada.");
        }
        return submission;
    }

    private ActivitySubmission getSubmissionLocked(UUID activityId, UUID submissionId) {
        ActivitySubmission submission = submissionRepository.findLocked(submissionId)
                .orElseThrow(() -> notFound("Entrega não encontrada."));
        if (!submission.getActivity().getId().equals(activityId)) throw notFound("Entrega não encontrada para esta atividade.");
        return submission;
    }

    private ActivitySubmission getSubmission(
            UUID activityId,
            UUID submissionId
    ) {
        ActivitySubmission submission = submissionRepository.findById(submissionId)
                .orElseThrow(() -> notFound("Entrega não encontrada."));

        if (!submission.getActivity().getId().equals(activityId)) {
            throw notFound("Entrega não encontrada para esta atividade.");
        }

        return submission;
    }

    private ActivityQuestion resolveQuestion(
            ActivitySubmission submission,
            SubmissionItemKind kind,
            UUID questionId
    ) {
        if (kind == SubmissionItemKind.QUESTION_RESPONSE) {
            if (questionId == null) {
                throw badRequest("QUESTION_RESPONSE exige questionId.");
            }

            ActivityQuestion question = questionRepository.findById(questionId)
                    .orElseThrow(() -> notFound("Questão não encontrada."));

            if (!question.getActivity().getId()
                    .equals(submission.getActivity().getId())) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "A questão não pertence à atividade desta entrega."
                );
            }

            return question;
        }

        if (questionId != null) {
            throw badRequest(
                    "Somente QUESTION_RESPONSE pode referenciar questionId."
            );
        }

        return null;
    }

    private String serializeContent(Object content) {
        if (content == null) {
            throw badRequest("Informe o conteúdo do item.");
        }

        try {
            String serialized = json.writeValueAsString(content);

            if (serialized.length() > 1_000_000) {
                throw badRequest(
                        "Conteúdo do item excede o limite de 1 MB."
                );
            }

            return serialized;
        } catch (ResponseStatusException error) {
            throw error;
        } catch (RuntimeException error) {
            throw badRequest(
                    "Conteúdo do item não pôde ser serializado."
            );
        }
    }

    private void ensureEditable(ActivitySubmission submission) {
        if (submission.isEditable() && submission.getDeadlineAt() != null
                && !Instant.now().isBefore(submission.getDeadlineAt())) {
            throw deadlineElapsed();
        }
        if (!submission.isEditable()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "A entrega já foi enviada e não pode mais ser alterada."
            );
        }
    }

    private ResponseStatusException deadlineElapsed() {
        return new ResponseStatusException(HttpStatus.CONFLICT,
                "O tempo da atividade terminou. Somente as respostas salvas até o prazo serão consideradas.");
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                message
        );
    }

    private ResponseStatusException notFound(String message) {
        return new ResponseStatusException(
                HttpStatus.NOT_FOUND,
                message
        );
    }

    public record SaveItem(
            SubmissionItemKind kind,
            UUID questionId,
            int position,
            Object content
    ) {}
}
