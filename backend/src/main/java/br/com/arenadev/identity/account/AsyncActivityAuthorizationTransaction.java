package br.com.arenadev.identity.account;

import br.com.arenadev.activity.ActivityAvailabilityWindow;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.UUID;

/**
 * R5e.2 internal transaction precondition, not a grant or an endpoint.
 * NOWAIT prevents this adapter from waiting in an inverted lock order with legacy flows.
 * Caller must start a NEW write transaction and finish the authorized operation in it.
 * Never call REQUIRES_NEW deadline finalization while these locks are held.
 */
@Service
public class AsyncActivityAuthorizationTransaction {
    private final JdbcTemplate jdbc;
    private final AsyncActivityAccessPolicy policy;

    public AsyncActivityAuthorizationTransaction(JdbcTemplate jdbc, AsyncActivityAccessPolicy policy) {
        this.jdbc=jdbc;
        this.policy=policy;
    }

    @Transactional(propagation=Propagation.MANDATORY)
    public Context lockAvailable(OidcUser principal, UUID activityId) {
        if (!policy.enabled()) throw unavailable();
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isCurrentTransactionReadOnly()) {
            throw new IllegalStateException("A autorização transacional exige uma transação de escrita.");
        }
        var identity=StudentEnrollmentClaimController.requireOidc(principal);
        if (principal.getAuthorities().stream().noneMatch(a->"ROLE_STUDENT".equals(a.getAuthority())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        // Precheck identity and membership before acquiring activity locks (no unauthorized locks).
        var memberships=jdbc.query("""
                select a.student_id, e.id as enrollment_id
                  from student_account_identities i
                  join student_accounts a on a.id=i.account_id and a.status='ACTIVE'
                  join students st on st.id=a.student_id and st.active and st.anonymized_at is null
                  join enrollments e on e.student_id=st.id and e.active
                  join classrooms c on c.id=e.classroom_id and c.active and c.student_study_access_enabled
                  join activities ac on ac.classroom_id=c.id and ac.resource_kind='INTERNAL'
                 where i.issuer=? and i.subject=? and i.method='OIDC' and i.revoked_at is null and ac.id=?
                """, (rs,n)->new Context(activityId,rs.getObject("enrollment_id",UUID.class),rs.getObject("student_id",UUID.class)),
                identity.issuer(),identity.subject(),activityId);
        if(memberships.size()!=1) throw unavailable();
        var activity=lockedQuery("""
                select id from activities where id=? and resource_kind='INTERNAL' for update nowait
                """,(rs,n)->rs.getObject("id",UUID.class),activityId);
        if(activity.size()!=1) throw unavailable();
        // Recheck the same membership with shared locks; revocations cannot commit until caller exits.
        var locked=lockedQuery("""
                select a.student_id, e.id as enrollment_id
                  from student_account_identities i
                  join student_accounts a on a.id=i.account_id and a.status='ACTIVE'
                  join students st on st.id=a.student_id and st.active and st.anonymized_at is null
                  join enrollments e on e.student_id=st.id and e.active
                  join classrooms c on c.id=e.classroom_id and c.active and c.student_study_access_enabled
                  join activities ac on ac.classroom_id=c.id and ac.resource_kind='INTERNAL'
                 where i.issuer=? and i.subject=? and i.method='OIDC' and i.revoked_at is null and ac.id=?
                 for share of i,a,st,e,c nowait
                """,(rs,n)->new Context(activityId,rs.getObject("enrollment_id",UUID.class),rs.getObject("student_id",UUID.class)),
                identity.issuer(),identity.subject(),activityId);
        if(locked.size()!=1 || !locked.getFirst().equals(memberships.getFirst())) throw unavailable();
        if(!windowOpen(activityId)) throw unavailable();
        if(!Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from activity_questions where activity_id=?)",Boolean.class,activityId)))
            throw unavailable();
        return locked.getFirst();
    }

    /** No state mutation; expiration must be finalized BEFORE this transaction starts. */
    @Transactional(propagation=Propagation.MANDATORY)
    public Context lockEditableAttempt(OidcUser principal, UUID activityId, UUID submissionId) {
        OwnAttempt attempt=lockOwnAttempt(principal,activityId,submissionId);
        if(!attempt.editableAt(Instant.now()))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Tentativa não está disponível para edição.");
        return attempt.context();
    }

    /** Locks the caller's own internal attempt in any status; does not imply it can be edited. */
    @Transactional(propagation=Propagation.MANDATORY)
    public OwnAttempt lockOwnAttempt(OidcUser principal, UUID activityId, UUID submissionId) {
        Context context=lockAvailable(principal,activityId);
        var attempts=lockedQuery("""
                select status,deadline_at,submitted_at from activity_submissions
                 where id=? and activity_id=? and enrollment_id=? and source='ARENA' and attempt_number=1
                 for update nowait
                """,(rs,n)->new OwnAttempt(context,rs.getString("status"),instant(rs,"deadline_at"),instant(rs,"submitted_at")),
                submissionId,activityId,context.enrollmentId());
        if(attempts.size()!=1) throw unavailable();
        return attempts.getFirst();
    }

    /**
     * Clock check right before a write, for a caller that already holds {@link #lockAvailable}
     * in this transaction. It authorizes nothing by itself.
     */
    @Transactional(propagation=Propagation.MANDATORY)
    public void recheckWindow(UUID activityId) {
        if(!windowOpen(activityId))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"O prazo da atividade terminou.");
    }

    private boolean windowOpen(UUID activityId) {
        var windows=lockedQuery("""
                select published_at,opens_at,closes_at,revoked_at from activity_availability
                 where activity_id=? for share nowait
                """,(rs,n)->new ActivityAvailabilityWindow(activityId, instant(rs,"published_at"),instant(rs,"opens_at"),
                instant(rs,"closes_at"),instant(rs,"revoked_at")),activityId);
        return windows.size()==1 && windows.getFirst().stateAt(Instant.now())==ActivityAvailabilityWindow.State.AVAILABLE;
    }

    private <T> java.util.List<T> lockedQuery(String sql, org.springframework.jdbc.core.RowMapper<T> mapper, Object... args) {
        try {
            return jdbc.query(sql, mapper, args);
        } catch (org.springframework.dao.DataAccessException error) {
            // PostgreSQL marks the current transaction aborted on NOWAIT conflict.
            // Never continue in it or retry implicitly.
            if (error.getMostSpecificCause() instanceof java.sql.SQLException sqlError
                    && "55P03".equals(sqlError.getSQLState())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,"A autorização está sendo atualizada. Tente novamente.",error);
            }
            throw error;
        }
    }

    private static Instant instant(java.sql.ResultSet rs,String name) throws java.sql.SQLException {
        var timestamp=rs.getTimestamp(name);
        return timestamp==null?null:timestamp.toInstant();
    }

    private static ResponseStatusException unavailable(){
        return new ResponseStatusException(HttpStatus.NOT_FOUND,"Atividade não encontrada ou indisponível.");
    }
    public record OwnAttempt(Context context, String status, Instant deadline, Instant submittedAt) {
        public boolean editableAt(Instant now) {
            return "IN_PROGRESS".equals(status) && (deadline==null || now.isBefore(deadline));
        }
    }
    public record Context(UUID activityId, UUID enrollmentId, UUID studentId) {}
}
