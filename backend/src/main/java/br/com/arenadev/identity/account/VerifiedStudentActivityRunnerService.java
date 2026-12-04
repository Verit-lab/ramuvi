package br.com.arenadev.identity.account;

import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.submission.ActivitySubmission;
import br.com.arenadev.submission.ActivitySubmissionRepository;
import br.com.arenadev.submission.ActivitySubmissionService;
import br.com.arenadev.submission.ParticipantActivityProjection;
import br.com.arenadev.submission.ParticipantActivityProjection.ActivityCard;
import br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest;
import br.com.arenadev.submission.SubmissionItemService;
import br.com.arenadev.submission.SubmissionProcessEvidenceService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.UUID;

/**
 * Asynchronous runner for a verified student, exposed by {@link VerifiedStudentActivityRunnerController}. Identity and
 * enrollment come only from {@link AsyncActivityAuthorizationTransaction}, and attempt entities
 * are read only after it. Call without an outer transaction. An expired attempt is a 409 here
 * and is finalized by the sweep or a legacy entry point, never under these locks.
 */
@Service
public class VerifiedStudentActivityRunnerService {
    private final AsyncActivityAuthorizationTransaction authorization;
    private final ActivitySubmissionService submissionService;
    private final SubmissionItemService itemService;
    private final SubmissionProcessEvidenceService evidenceService;
    private final ParticipantActivityProjection projection;
    private final ActivityRepository activityRepository;
    private final ActivitySubmissionRepository submissionRepository;
    @PersistenceContext
    private EntityManager entityManager;

    public VerifiedStudentActivityRunnerService(
            AsyncActivityAuthorizationTransaction authorization,
            ActivitySubmissionService submissionService,
            SubmissionItemService itemService,
            SubmissionProcessEvidenceService evidenceService,
            ParticipantActivityProjection projection,
            ActivityRepository activityRepository,
            ActivitySubmissionRepository submissionRepository
    ) {
        this.authorization = authorization;
        this.submissionService = submissionService;
        this.itemService = itemService;
        this.evidenceService = evidenceService;
        this.projection = projection;
        this.activityRepository = activityRepository;
        this.submissionRepository = submissionRepository;
    }

    /** Starts or resumes. A submitted attempt is returned as it is. */
    @Transactional
    public ActivityCard start(OidcUser principal, UUID activityId) {
        requireFreshTransaction();
        var context = authorization.lockAvailable(principal, activityId);
        ActivitySubmission submission = submissionService.startUnderAuthorization(activityId, context.enrollmentId());
        entityManager.flush(); // A new attempt must be visible to the JDBC lock below.
        var attempt = authorization.lockOwnAttempt(principal, activityId, submission.getId());
        if ("IN_PROGRESS".equals(attempt.status()) && !attempt.editableAt(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "O tempo da atividade terminou.");
        }
        // The sweep may have committed between the JPA read and the lock.
        entityManager.refresh(submission);
        return checkedCard(activityId, submission.getId());
    }

    @Transactional
    public ActivityCard save(OidcUser principal, UUID activityId, UUID submissionId, UUID itemId,
                             SaveItemRequest request) {
        requireFreshTransaction();
        var context = authorization.lockEditableAttempt(principal, activityId, submissionId);
        var command = projection.toCommand(activityId, submissionId, request);
        authorization.recheckWindow(activityId);
        itemService.saveItemUnderAuthorization(activityId, context.enrollmentId(), submissionId, itemId, command);
        return checkedCard(activityId, submissionId);
    }

    @Transactional
    public ActivityCard delete(OidcUser principal, UUID activityId, UUID submissionId, UUID itemId) {
        requireFreshTransaction();
        var context = authorization.lockEditableAttempt(principal, activityId, submissionId);
        authorization.recheckWindow(activityId);
        itemService.deleteItemUnderAuthorization(activityId, context.enrollmentId(), submissionId, itemId);
        return checkedCard(activityId, submissionId);
    }

    /** Repeating a submit returns the card without grading or recording evidence again. */
    @Transactional
    public ActivityCard submit(OidcUser principal, UUID activityId, UUID submissionId) {
        requireFreshTransaction();
        var attempt = authorization.lockOwnAttempt(principal, activityId, submissionId);
        if (attempt.submittedAt() != null) {
            if (!java.util.Set.of("SUBMITTED", "UNDER_REVIEW", "GRADED", "RETURNED").contains(attempt.status())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Estado da tentativa incompatível com o envio.");
            }
        } else {
            authorization.recheckWindow(activityId);
            // The core rejects a non-editable or expired attempt with 409.
            itemService.submitUnderAuthorization(activityId, attempt.context().enrollmentId(), submissionId);
        }
        return checkedCard(activityId, submissionId);
    }

    @Transactional
    public void paste(OidcUser principal, UUID activityId, UUID submissionId, UUID itemId, int characterCount) {
        requireFreshTransaction();
        authorization.lockEditableAttempt(principal, activityId, submissionId);
        authorization.recheckWindow(activityId);
        try {
            evidenceService.recordPaste(activityId, submissionId, itemId, characterCount);
        } catch (IllegalStateException notEditable) {
            if (notEditable.getCause() != null) throw notEditable;
            throw new ResponseStatusException(HttpStatus.CONFLICT, notEditable.getMessage(), notEditable);
        }
        authorization.recheckWindow(activityId);
    }

    private void requireFreshTransaction() {
        if (!TransactionAspectSupport.currentTransactionStatus().isNewTransaction()) {
            throw new IllegalStateException("O runner exige uma nova transação de escrita, sem contexto JPA externo.");
        }
    }

    private ActivityCard checkedCard(UUID activityId, UUID submissionId) {
        // Return the stored timestamp precision, including on the first successful submit.
        entityManager.flush();
        ActivitySubmission persisted = submissionRepository.findById(submissionId).orElseThrow();
        entityManager.refresh(persisted);
        ActivityCard result = projection.project(
                activityRepository.findById(activityId).orElseThrow(), persisted);
        // A window that closes while the command is processed aborts the transaction.
        authorization.recheckWindow(activityId);
        return result;
    }
}
