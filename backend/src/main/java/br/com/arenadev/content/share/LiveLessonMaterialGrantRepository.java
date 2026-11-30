package br.com.arenadev.content.share;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.util.UUID;

/** Persistence-only mutations; resource archival does not depend on snapshot delivery. */
@Repository
public class LiveLessonMaterialGrantRepository {
    private final JdbcTemplate jdbc;

    public LiveLessonMaterialGrantRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // Use the wall clock after lock acquisition; PostgreSQL now() is transaction-start time.
    /** Caller owns the session lock and resource read lock. */
    void replace(UUID sessionId, UUID resourceId, UUID snapshotId, UUID id) {
        jdbc.update("""
                update live_lesson_material_grants set revoked_at=greatest(clock_timestamp(),granted_at)
                where session_id=? and source_resource_id=? and revoked_at is null
                """, sessionId, resourceId);
        jdbc.update("""
                insert into live_lesson_material_grants(id,session_id,snapshot_id,source_resource_id)
                values (?,?,?,?)
                """, id, sessionId, snapshotId, resourceId);
    }

    boolean revoke(UUID sessionId, UUID id) {
        return jdbc.update("""
                update live_lesson_material_grants set revoked_at=coalesce(revoked_at,greatest(clock_timestamp(),granted_at))
                where session_id=? and id=?
                """, sessionId, id) == 1;
    }

    /** Caller owns the resource write lock and transaction. */
    public void revokeForArchivedResource(UUID resourceId) {
        jdbc.update("""
                update live_lesson_material_grants set revoked_at=greatest(clock_timestamp(),granted_at)
                where source_resource_id=? and revoked_at is null
                """, resourceId);
    }
}
