package br.com.arenadev.content.share;

import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.content.LearningResourceRepository;
import br.com.arenadev.session.ClassSessionRepository;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionStatus;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/** Session-specific grants. A Library snapshot is reused; no public share link is issued. */
@Service
public class LiveLessonMaterialService {
    static final int MAX_ACTIVE = 20;
    private final JdbcTemplate jdbc;
    private final ClassSessionRepository sessions;
    private final LearningResourceRepository resources;
    private final LibraryShareService snapshots;
    private final SessionJoinService joins;
    private final EnrollmentRepository enrollments;
    private final LiveLessonMaterialGrantRepository grants;

    public LiveLessonMaterialService(JdbcTemplate jdbc, ClassSessionRepository sessions,
                                     LearningResourceRepository resources, LibraryShareService snapshots,
                                     SessionJoinService joins, EnrollmentRepository enrollments,
                                     LiveLessonMaterialGrantRepository grants) {
        this.jdbc = jdbc;
        this.sessions = sessions;
        this.resources = resources;
        this.snapshots = snapshots;
        this.joins = joins;
        this.enrollments = enrollments;
        this.grants = grants;
    }

    private static final String ACTIVE = """
            from live_lesson_material_grants g
            join learning_resource_snapshots s on s.id=g.snapshot_id and s.source_resource_id=g.source_resource_id
            join learning_resources r on r.id=g.source_resource_id
            join class_sessions c on c.id=g.session_id
            join classrooms t on t.id=c.classroom_id
            where g.session_id=? and g.revoked_at is null
              and c.status='ACTIVE' and t.active and r.library_visible
              and r.archived_at is null and r.classroom_id is null
            """;

    @Transactional(readOnly = true)
    public List<GrantView> teacherList(UUID sessionId) {
        if (!sessions.existsById(sessionId)) throw unavailable();
        return list(sessionId);
    }

    @Transactional
    public GrantView grant(UUID sessionId, UUID resourceId) {
        var session = sessions.findByIdForUpdate(sessionId).orElseThrow(LiveLessonMaterialService::unavailable);
        if (session.getStatus() != SessionStatus.ACTIVE || !session.getClassroom().isActive()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A aula não está ativa.");
        }
        if (resourceId == null) throw new IllegalArgumentException("Informe um material.");
        var resource = resources.findByIdForShare(resourceId).orElseThrow(LiveLessonMaterialService::unavailable);
        if (!resource.isLibraryVisible() || resource.getArchivedAt() != null || resource.getClassroom() != null) {
            throw unavailable();
        }
        var current = list(sessionId);
        var existing = current.stream().filter(g -> g.resourceId().equals(resourceId)).findFirst();
        if (existing.isEmpty() && current.size() >= MAX_ACTIVE) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Limite de 20 materiais disponíveis por aula.");
        }
        UUID snapshot = snapshots.ensureSnapshot(resource);
        if (existing.isPresent() && existing.get().snapshotId().equals(snapshot)) return existing.get();
        UUID id = UUID.randomUUID();
        grants.replace(sessionId, resourceId, snapshot, id);
        return list(sessionId).stream().filter(g -> g.id().equals(id)).findFirst().orElseThrow();
    }

    @Transactional
    public void revoke(UUID sessionId, UUID grantId) {
        sessions.findByIdForUpdate(sessionId).orElseThrow(LiveLessonMaterialService::unavailable);
        if (!grants.revoke(sessionId, grantId)) throw unavailable();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<MaterialCard> participantList(String code, String token) {
        return list(authorize(code, token)).stream()
                .map(g -> new MaterialCard(g.id(), g.title(), g.revision(), g.format())).toList();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public MaterialContent content(String code, String token, UUID grantId) {
        var snapshot = authorizedSnapshot(code, token, grantId);
        var delivery = snapshots.delivery(snapshot);
        return new MaterialContent(snapshot.title(), snapshot.summary(), snapshot.format().name(),
                snapshot.body(), snapshot.sourceUrl(), snapshot.sourceLabel(), snapshot.revision(),
                snapshot.copyProtected(), snapshot.sourceUrl() != null, delivery.status(),
                delivery.notice(), delivery.placements());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public String mediaBody(String code, String token, UUID grantId) {
        return authorizedSnapshot(code, token, grantId).body();
    }

    private LibraryShareService.SnapshotContent authorizedSnapshot(String code, String token, UUID id) {
        UUID sessionId = authorize(code, token);
        var ids = jdbc.query("select g.snapshot_id " + ACTIVE + " and g.id=?",
                (rs, row) -> rs.getObject(1, UUID.class), sessionId, id);
        if (ids.isEmpty()) throw unavailable();
        return snapshots.snapshot(ids.getFirst());
    }

    private UUID authorize(String code, String token) {
        var session = joins.lookup(code);
        var participant = joins.validateParticipantToken(session.sessionId(), token);
        var enrollment = enrollments.findByClassroomIdAndStudentId(session.classroomId(), participant.getStudent().getId())
                .filter(Enrollment::isActive).orElseThrow(LiveLessonMaterialService::unavailable);
        if (!enrollment.getClassroom().isActive()) throw unavailable();
        return session.sessionId();
    }

    private List<GrantView> list(UUID sessionId) {
        return jdbc.query("""
                select g.id,g.source_resource_id,g.snapshot_id,s.title,s.revision,s.format
                """ + ACTIVE + " order by g.granted_at,g.id", (rs, row) -> new GrantView(
                rs.getObject("id", UUID.class), rs.getObject("source_resource_id", UUID.class),
                rs.getObject("snapshot_id", UUID.class), rs.getString("title"),
                rs.getInt("revision"), rs.getString("format")), sessionId);
    }

    private static ResourceNotFoundException unavailable() {
        return new ResourceNotFoundException("Material indisponível nesta aula.");
    }

    public record GrantView(UUID id, UUID resourceId, UUID snapshotId, String title, int revision, String format) {}
    public record MaterialCard(UUID id, String title, int revision, String format) {}
    public record MaterialContent(String title, String summary, String format, String body,
                                  String sourceUrl, String sourceLabel, int revision, boolean copyProtected,
                                  boolean externalReference, String interactiveStatus, String interactiveNotice,
                                  List<LibraryShareService.Placement> interactive) {}
}
