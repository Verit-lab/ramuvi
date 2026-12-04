package br.com.arenadev.identity.account;

import br.com.arenadev.activity.ActivityRepository;
import br.com.arenadev.submission.ActivitySubmission;
import br.com.arenadev.submission.ActivitySubmissionRepository;
import br.com.arenadev.submission.ParticipantActivityProjection;
import br.com.arenadev.submission.ParticipantActivityProjection.ActivityCard;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Read-only card of one currently eligible activity, with the caller's own internal attempt.
 * Never creates, expires or locks anything. Same eligibility filters as the catalog.
 * Before the attempt starts, no question, option or item is returned.
 */
@Service
public class VerifiedStudentActivityViewService {
    private final JdbcTemplate jdbc;
    private final StudentAccountService accounts;
    private final AsyncActivityAccessPolicy policy;
    private final ParticipantActivityProjection projection;
    private final ActivityRepository activityRepository;
    private final ActivitySubmissionRepository submissionRepository;

    public VerifiedStudentActivityViewService(JdbcTemplate jdbc, StudentAccountService accounts,
                                              AsyncActivityAccessPolicy policy,
                                              ParticipantActivityProjection projection,
                                              ActivityRepository activityRepository,
                                              ActivitySubmissionRepository submissionRepository) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.policy = policy;
        this.projection = projection;
        this.activityRepository = activityRepository;
        this.submissionRepository = submissionRepository;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ActivityCard view(OidcUser principal, UUID activityId) {
        if (!policy.enabled()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var identity = StudentEnrollmentClaimController.requireOidc(principal);
        if (principal.getAuthorities().stream().noneMatch(a -> "ROLE_STUDENT".equals(a.getAuthority())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var account = accounts.findActiveVerifiedOidcAccount(identity.issuer(), identity.subject())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identidade não autorizada."));
        if (account.studentId() == null)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vincule sua conta a uma turma.");

        Timestamp now = Timestamp.from(Instant.now());
        List<Optional<UUID>> rows = jdbc.query("""
                select s.id as submission_id
                  from enrollments e
                  join students st on st.id=e.student_id and st.active and st.anonymized_at is null
                  join classrooms c on c.id=e.classroom_id and c.active and c.student_study_access_enabled
                  join activities ac on ac.classroom_id=c.id and ac.resource_kind='INTERNAL'
                  join activity_availability w on w.activity_id=ac.id
                  left join activity_submissions s on s.activity_id=ac.id and s.enrollment_id=e.id
                       and s.attempt_number=1 and s.source='ARENA'
                 where e.student_id=? and e.active and ac.id=?
                   and w.revoked_at is null and w.published_at<=?
                   and (w.opens_at is null or w.opens_at<=?)
                   and (w.closes_at is null or w.closes_at>?)
                   and exists (select 1 from activity_questions q where q.activity_id=ac.id)
                """, (rs, n) -> Optional.ofNullable(rs.getObject("submission_id", UUID.class)),
                account.studentId(), activityId, now, now, now);
        if (rows.size() != 1)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Atividade não encontrada ou indisponível.");

        ActivitySubmission submission = rows.getFirst()
                .map(id -> submissionRepository.findById(id).orElseThrow())
                .orElse(null);
        ActivityCard card = projection.project(activityRepository.findById(activityId).orElseThrow(), submission);
        if (submission != null) return card;
        return new ActivityCard(card.id(), card.title(), card.topic(), card.points(), card.onTimeBonus(),
                List.of(), null, card.submissionStatus(), null, null, card.activityUpdatedAt(), List.of(),
                null, null, null, card.timeLimitMinutes(), null, card.serverNow());
    }
}
