package br.com.arenadev.identity.account;

import br.com.arenadev.activity.Activity;
import br.com.arenadev.activity.ActivityAvailabilityWindow;
import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.activity.ActivityResourceKind;
import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.study.StudyAccessPolicy;
import br.com.arenadev.submission.ActivitySubmission;
import br.com.arenadev.submission.SubmissionSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.UUID;

/**
 * R5c read-only authorization foundation. Not an HTTP route.
 * Future mutation callers must reload availability from the repository and
 * revalidate identity, enrollment, activity, window and attempt under the
 * agreed transaction/lock protocol. A successful check is not a durable grant.
 */
@Service
public class AsyncActivityAccessPolicy {
    private final StudentAccountService accounts;
    private final ActivityRepository activities;
    private final EnrollmentRepository enrollments;
    private final StudyAccessPolicy study;
    private final boolean enabled;

    public AsyncActivityAccessPolicy(StudentAccountService accounts, ActivityRepository activities,
            EnrollmentRepository enrollments, StudyAccessPolicy study,
            @Value("${app.student-identity.async-activities-enabled:false}") boolean async,
            @Value("${app.student-identity.oidc.enabled:false}") boolean oidc,
            @Value("${app.student-identity.enrollment-claim-enabled:false}") boolean claim,
            @Value("${app.student-identity.study-session-enabled:false}") boolean studySession) {
        this.accounts = accounts;
        this.activities = activities;
        this.enrollments = enrollments;
        this.study = study;
        this.enabled = async && oidc && claim && studySession;
    }

    public boolean enabled() { return enabled; }

    @Transactional(readOnly = true)
    public Context requireAvailable(OidcUser principal, UUID activityId, ActivityAvailabilityWindow trustedWindow,
                                    Instant now) {
        if (!enabled) throw unavailable();
        var identity = StudentEnrollmentClaimController.requireOidc(principal);
        if (principal.getAuthorities().stream().noneMatch(a -> "ROLE_STUDENT".equals(a.getAuthority()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        var account = accounts.findActiveVerifiedOidcAccount(identity.issuer(), identity.subject())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if (account.studentId() == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        Activity activity = activities.findById(activityId)
                .filter(a -> a.getResourceKind() == ActivityResourceKind.INTERNAL)
                .orElseThrow(AsyncActivityAccessPolicy::unavailable);
        Enrollment enrollment = enrollments
                .findByStudentIdAndClassroomIdAndActiveTrue(account.studentId(), activity.getClassroom().getId())
                .filter(study::canAccessVerifiedAccountStudy).orElseThrow(AsyncActivityAccessPolicy::unavailable);
        if (trustedWindow == null || !activityId.equals(trustedWindow.activityId()) || trustedWindow.stateAt(now) != ActivityAvailabilityWindow.State.AVAILABLE) {
            throw unavailable();
        }
        return new Context(activity.getId(), enrollment.getId(), account.studentId());
    }

    /** Defense-in-depth for a future write adapter. Does not mutate or finalize attempts. */
    @Transactional(readOnly = true)
    public Context requireWritableAttempt(OidcUser principal, UUID activityId, ActivityAvailabilityWindow trustedWindow,
                                          ActivitySubmission submission, Instant now) {
        Context context = requireAvailable(principal, activityId, trustedWindow, now);
        if (submission == null
                || !context.activityId().equals(submission.getActivity().getId())
                || !context.enrollmentId().equals(submission.getEnrollment().getId())
                || submission.getSource() != SubmissionSource.ARENA) throw unavailable();
        if (!submission.isEditable() ||
                (submission.getDeadlineAt() != null && !now.isBefore(submission.getDeadlineAt()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Tentativa não está disponível para edição.");
        }
        return context;
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Atividade não encontrada ou indisponível.");
    }

    public record Context(UUID activityId, UUID enrollmentId, UUID studentId) {}
}
