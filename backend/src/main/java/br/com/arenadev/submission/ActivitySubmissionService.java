
package br.com.arenadev.submission;

import br.com.arenadev.activity.Activity;
import br.com.arenadev.activity.ActivityAvailability;
import br.com.arenadev.activity.ActivityAvailabilityRepository;
import br.com.arenadev.activity.ActivityAvailabilityWindow;
import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.activity.ActivityResourceKind;
import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class ActivitySubmissionService {
    private final ActivityRepository activityRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final ActivitySubmissionRepository submissionRepository;
    private final ActivityAvailabilityRepository availabilityRepository;

    public ActivitySubmissionService(ActivityRepository activityRepository, EnrollmentRepository enrollmentRepository,
                                     ActivitySubmissionRepository submissionRepository,
                                     ActivityAvailabilityRepository availabilityRepository) {
        this.activityRepository = activityRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.submissionRepository = submissionRepository;
        this.availabilityRepository = availabilityRepository;
    }

    @Transactional
    public ActivitySubmission start(UUID activityId, UUID enrollmentId) {
        Activity activity = lockActivity(activityId);
        Enrollment enrollment = eligibleEnrollment(activity, enrollmentId);

        return submissionRepository
                .findByActivityIdAndEnrollmentIdAndAttemptNumber(activityId, enrollmentId, 1)
                .orElseGet(() -> submissionRepository.save(new ActivitySubmission(activity, enrollment, 1, SubmissionSource.ARENA)));
    }

    /**
     * Internal start/resume for a caller that already authorized the identity in the current
     * write transaction. Shares the Activity lock with {@link #start}. An existing attempt is
     * returned with its persisted deadline, whatever its status.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public ActivitySubmission startUnderAuthorization(UUID activityId, UUID enrollmentId) {
        Activity activity = lockActivity(activityId);
        if (activity.getResourceKind() != ActivityResourceKind.INTERNAL) throw unavailable();
        Enrollment enrollment = eligibleEnrollment(activity, enrollmentId);

        ActivityAvailabilityWindow window = availabilityRepository.findByActivityId(activityId)
                .map(ActivityAvailability::window)
                .filter(candidate -> candidate.stateAt(Instant.now()) == ActivityAvailabilityWindow.State.AVAILABLE)
                .orElseThrow(this::unavailable);

        var existing = submissionRepository
                .findByActivityIdAndEnrollmentIdAndAttemptNumber(activityId, enrollmentId, 1);
        if (existing.isPresent()) {
            if (existing.get().getSource() != SubmissionSource.ARENA) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "A tentativa existente tem origem externa.");
            }
            return existing.get();
        }

        ActivitySubmission created;
        try {
            created = ActivitySubmission.startWithin(activity, enrollment, window);
        } catch (IllegalStateException closedMeanwhile) {
            throw unavailable();
        }
        return submissionRepository.save(created);
    }

    @Transactional(readOnly = true)
    public ActivitySubmission get(UUID activityId, UUID submissionId) {
        ActivitySubmission submission = submissionRepository.findById(submissionId)
                .orElseThrow(() -> notFound("Entrega não encontrada."));
        if (!submission.getActivity().getId().equals(activityId)) {
            throw notFound("Entrega não encontrada para esta atividade.");
        }
        return submission;
    }

    @Transactional(readOnly = true)
    public List<ActivitySubmission> list(UUID activityId) {
        if (!activityRepository.existsById(activityId)) {
            throw notFound("Atividade não encontrada.");
        }
        return submissionRepository.findByActivityIdOrderByUpdatedAtDesc(activityId);
    }

    private Activity lockActivity(UUID activityId) {
        return activityRepository.findLocked(activityId)
                .orElseThrow(() -> notFound("Atividade não encontrada."));
    }

    private Enrollment eligibleEnrollment(Activity activity, UUID enrollmentId) {
        Enrollment enrollment = enrollmentRepository.findById(enrollmentId)
                .orElseThrow(() -> notFound("Matrícula não encontrada."));

        if (!enrollment.isActive()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Matrícula inativa.");
        }
        if (!activity.getClassroom().getId().equals(enrollment.getClassroom().getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A matrícula não pertence à turma da atividade.");
        }
        return enrollment;
    }

    private ResponseStatusException unavailable() {
        return notFound("Atividade não encontrada ou indisponível.");
    }

    private ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }
}
