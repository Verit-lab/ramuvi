package br.com.arenadev.submission;

import br.com.arenadev.activity.Activity;
import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.submission.ParticipantActivityProjection.ActivityCard;
import br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/join/{code}/activities")
public class ParticipantSubmissionController {

    private final SessionJoinService joinService;
    private final ActivityRepository activityRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final ActivitySubmissionRepository submissionRepository;
    private final ActivitySubmissionService submissionService;
    private final SubmissionItemService itemService;
    private final SubmissionDeadlineService deadlineService;
    private final ParticipantActivityProjection projection;
    private final org.springframework.transaction.support.TransactionTemplate transaction;

    public ParticipantSubmissionController(
            SessionJoinService joinService,
            ActivityRepository activityRepository,
            EnrollmentRepository enrollmentRepository,
            ActivitySubmissionRepository submissionRepository,
            ActivitySubmissionService submissionService,
            SubmissionItemService itemService,
            SubmissionDeadlineService deadlineService,
            ParticipantActivityProjection projection,
            org.springframework.transaction.PlatformTransactionManager txManager
    ) {
        this.joinService = joinService;
        this.activityRepository = activityRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.submissionRepository = submissionRepository;
        this.submissionService = submissionService;
        this.itemService = itemService;
        this.deadlineService = deadlineService;
        this.projection = projection;
        this.transaction = new org.springframework.transaction.support.TransactionTemplate(txManager);
    }

    @GetMapping
    public List<ActivityCard> list(
            @PathVariable String code,
            @RequestHeader("X-Participant-Token") String token
    ) {
        ParticipantContext ctx = participant(code, token);
        return activityRepository.findByClassroomIdOrderByUpdatedAtDesc(ctx.enrollment().getClassroom().getId())
                .stream()
                .map(activity -> card(activity, ctx.enrollment()))
                .toList();
    }

    @PostMapping("/{activityId}/start")
    public ActivityCard start(
            @PathVariable String code,
            @PathVariable UUID activityId,
            @RequestHeader("X-Participant-Token") String token
    ) {
        ParticipantContext ctx = participant(code, token);
        requireActivityInClassroom(activityId, ctx.enrollment());
        transaction.executeWithoutResult(status -> {
            UUID enrollment = joinService.lockSubmissionEnrollment(code,token,activityId);
            submissionService.start(activityId,enrollment);
        });
        return card(activityRepository.findById(activityId).orElseThrow(), participant(code,token).enrollment());
    }

    @PutMapping("/{activityId}/submissions/{submissionId}/items/{itemId}")
    public ActivityCard saveItem(
            @PathVariable String code,
            @PathVariable UUID activityId,
            @PathVariable UUID submissionId,
            @PathVariable UUID itemId,
            @RequestHeader("X-Participant-Token") String token,
            @RequestBody SaveItemRequest request
    ) {
        ParticipantContext ctx = participant(code, token);
        requireOwnSubmission(activityId, submissionId, ctx.enrollment());
        // Expiration is an independent server operation, before obtaining academic-write locks.
        deadlineService.expireIfDue(submissionId);
        transaction.executeWithoutResult(status -> {
            UUID enrollment = joinService.lockSubmissionEnrollment(code,token,activityId);
            itemService.saveItemUnderAuthorization(activityId,enrollment,submissionId,itemId,
                    projection.toCommand(activityId,submissionId,request));
        });
        return card(activityRepository.findById(activityId).orElseThrow(), participant(code,token).enrollment());
    }

    @PostMapping("/{activityId}/submissions/{submissionId}/submit")
    public ActivityCard submit(
            @PathVariable String code,
            @PathVariable UUID activityId,
            @PathVariable UUID submissionId,
            @RequestHeader("X-Participant-Token") String token
    ) {
        ParticipantContext ctx = participant(code, token);
        requireOwnSubmission(activityId, submissionId, ctx.enrollment());
        deadlineService.expireIfDue(submissionId);
        transaction.executeWithoutResult(status -> {
            UUID enrollment=joinService.lockSubmissionEnrollment(code,token,activityId);
            ActivitySubmission submission=submissionRepository.findLocked(submissionId)
                    .filter(s -> s.getActivity().getId().equals(activityId) &&
                            s.getEnrollment().getId().equals(enrollment) && s.getSource()==SubmissionSource.ARENA)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Entrega não encontrada."));
            if (!submission.isEditable() && submission.getDeadlineAt()!=null &&
                    submission.getDeadlineAt().equals(submission.getSubmittedAt())) return;
            itemService.submitUnderAuthorization(activityId,enrollment,submissionId);
        });
        return card(activityRepository.findById(activityId).orElseThrow(), participant(code,token).enrollment());
    }

    private ActivityCard card(Activity activity, Enrollment enrollment) {
        ActivitySubmission submission = submissionRepository
                .findByActivityIdAndEnrollmentIdAndAttemptNumber(activity.getId(), enrollment.getId(), 1)
                .orElse(null);
        if (submission != null && submission.isEditable() && submission.getDeadlineAt() != null
                && !Instant.now().isBefore(submission.getDeadlineAt())) {
            submission = deadlineService.expireIfDue(submission.getId());
        }
        return projection.project(activity, submission);
    }

    private ParticipantContext participant(String code, String token) {
        SessionJoinService.PublicSessionView session = joinService.lookup(code);
        SessionParticipant participant = joinService.validateParticipantToken(session.sessionId(), token);
        Enrollment enrollment = enrollmentRepository
                .findByClassroomIdAndStudentId(session.classroomId(), participant.getStudent().getId())
                .filter(Enrollment::isActive)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Matrícula ativa não encontrada."));
        return new ParticipantContext(participant, enrollment);
    }

    private void requireActivityInClassroom(UUID activityId, Enrollment enrollment) {
        Activity activity = activityRepository.findById(activityId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Atividade não encontrada."));
        if (!activity.getClassroom().getId().equals(enrollment.getClassroom().getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Atividade não pertence à turma do participante.");
        }
    }

    private void requireOwnSubmission(UUID activityId, UUID submissionId, Enrollment enrollment) {
        ActivitySubmission submission = submissionService.get(activityId, submissionId);
        if (!submission.getEnrollment().getId().equals(enrollment.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Entrega não pertence ao participante autenticado.");
        }
    }

    private record ParticipantContext(SessionParticipant participant, Enrollment enrollment) {}
}
