package br.com.arenadev.identity.account;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Metadata-only catalog. No entities, runner payload, deadline finalization or academic writes. */
@Service
public class VerifiedStudentActivityCatalogService {
    private static final int PAGE_SIZE = 25;
    private final JdbcTemplate jdbc;
    private final StudentAccountService accounts;
    private final AsyncActivityAccessPolicy policy;

    public VerifiedStudentActivityCatalogService(JdbcTemplate jdbc, StudentAccountService accounts,
                                                 AsyncActivityAccessPolicy policy) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.policy = policy;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CatalogPage list(OidcUser principal, int page) {
        if (!policy.enabled()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var identity = StudentEnrollmentClaimController.requireOidc(principal);
        if (principal.getAuthorities().stream().noneMatch(a -> "ROLE_STUDENT".equals(a.getAuthority())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var account = accounts.findActiveVerifiedOidcAccount(identity.issuer(), identity.subject())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identidade não autorizada."));
        if (account.studentId() == null)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vincule sua conta a uma turma.");
        if (page < 0 || page > 10000)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Página inválida.");

        Instant now = Instant.now();
        var rows = jdbc.query("""
                select ac.id, ac.title, ac.topic, c.name as classroom_name,
                       ac.time_limit_minutes, w.closes_at, s.deadline_at,
                       coalesce(s.status,'NOT_STARTED') as submission_status
                  from enrollments e
                  join classrooms c on c.id=e.classroom_id and c.active and c.student_study_access_enabled
                  join activities ac on ac.classroom_id=c.id and ac.resource_kind='INTERNAL'
                  join activity_availability w on w.activity_id=ac.id
                  left join activity_submissions s on s.activity_id=ac.id and s.enrollment_id=e.id
                       and s.attempt_number=1 and s.source='ARENA'
                 where e.student_id=? and e.active
                   and w.revoked_at is null and w.published_at<=?
                   and (w.opens_at is null or w.opens_at<=?)
                   and (w.closes_at is null or w.closes_at>?)
                   and exists (select 1 from activity_questions q where q.activity_id=ac.id)
                 order by w.closes_at asc nulls last, ac.id
                 limit ? offset ?
                """, (rs,n) -> new CatalogItem(rs.getObject("id",UUID.class), rs.getString("title"),
                rs.getString("topic"),rs.getString("classroom_name"), rs.getObject("time_limit_minutes",Integer.class),
                instant(rs,"closes_at"),instant(rs,"deadline_at"),rs.getString("submission_status")),
                account.studentId(), java.sql.Timestamp.from(now), java.sql.Timestamp.from(now),
                java.sql.Timestamp.from(now), PAGE_SIZE+1, page*PAGE_SIZE);
        return new CatalogPage(List.copyOf(rows.subList(0,Math.min(rows.size(),PAGE_SIZE))),page,
                rows.size()>PAGE_SIZE && page<10000, now);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var timestamp=rs.getTimestamp(column);
        return timestamp==null ? null : timestamp.toInstant();
    }

    public record CatalogItem(UUID id, String title, String topic, String classroomName,
                              Integer timeLimitMinutes, Instant closesAt, Instant deadlineAt, String submissionStatus) {}
    public record CatalogPage(List<CatalogItem> items, int page, boolean hasNext, Instant serverNow) {}
}
