package br.com.arenadev.submission;

import br.com.arenadev.session.SessionJoinService;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/join/{code}/activities/{activityId}/submissions/{submissionId}/evidence")
public class ParticipantProcessEvidenceController {
    private final SessionJoinService joinService;
    private final ActivitySubmissionRepository submissionRepository;
    private final SubmissionProcessEvidenceService evidenceService;
    private final org.springframework.transaction.support.TransactionTemplate transaction;

    public ParticipantProcessEvidenceController(
            SessionJoinService joinService,
            ActivitySubmissionRepository submissionRepository,
            SubmissionProcessEvidenceService evidenceService,
            org.springframework.transaction.PlatformTransactionManager txManager
    ) {
        this.joinService = joinService;
        this.submissionRepository = submissionRepository;
        this.evidenceService = evidenceService;
        this.transaction = new org.springframework.transaction.support.TransactionTemplate(txManager);
    }

    @PostMapping("/paste")
    public void paste(
            @PathVariable String code,
            @PathVariable UUID activityId,
            @PathVariable UUID submissionId,
            @RequestHeader("X-Participant-Token") String token,
            @RequestBody PasteRequest request
    ) {
        SessionJoinService.PublicSessionView session = joinService.lookup(code);
        SessionJoinService.JoinAccessView access = joinService.validateJoinAccess(code, token);
        ActivitySubmission submission = submissionRepository.findById(submissionId)
                .orElseThrow(() -> new IllegalArgumentException("Entrega não encontrada."));
        if (!submission.getActivity().getId().equals(activityId)
                || !submission.getEnrollment().getStudent().getId().equals(access.studentId())
                || !submission.getEnrollment().getClassroom().getId().equals(session.classroomId())) {
            throw new IllegalArgumentException("Entrega não pertence ao participante autenticado.");
        }
        transaction.executeWithoutResult(status -> {
            UUID enrollment = joinService.lockSubmissionEnrollment(code,token,activityId);
            var own=submissionRepository.findLocked(submissionId)
                    .filter(s -> s.getActivity().getId().equals(activityId) &&
                            s.getEnrollment().getId().equals(enrollment) && s.getSource()==SubmissionSource.ARENA)
                    .orElseThrow(() -> new IllegalArgumentException("Entrega não encontrada."));
            evidenceService.recordPaste(activityId, own.getId(), request.itemId(), request.characterCount());
        });
    }

    public record PasteRequest(UUID itemId, int characterCount) {}
}
