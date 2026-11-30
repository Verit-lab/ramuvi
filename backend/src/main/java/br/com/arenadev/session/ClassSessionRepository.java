package br.com.arenadev.session;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Pageable;
import java.util.Optional;
import java.util.UUID;

public interface ClassSessionRepository extends JpaRepository<ClassSession, UUID> {
    List<ClassSession> findByClassroomIdOrderByStartedAtDesc(UUID classroomId);

    boolean existsByClassroomIdAndStatus(UUID classroomId, SessionStatus status);

    boolean existsByClassroomId(UUID classroomId);

    Optional<ClassSession> findFirstByClassroomIdAndStatus(UUID classroomId, SessionStatus status);

    @Query("""
            select session.id from ClassSession session
            where session.status = :status and session.startedAt <= :cutoff
            order by session.startedAt, session.id
            """)
    List<UUID> findExpiredIds(@Param("status") SessionStatus status,
                              @Param("cutoff") Instant cutoff, Pageable page);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select session
            from ClassSession session
            where session.id = :id
            """)
    Optional<ClassSession> findByIdForUpdate(@Param("id") UUID id);

    /**
     * FOR SHARE on the session row: serializes with {@code finish} (FOR UPDATE) so a member join
     * either completes before the class is finished or observes FINISHED, never in between.
     */
    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("""
            select session
            from ClassSession session
            where session.id = :id
            """)
    Optional<ClassSession> findByIdForShare(@Param("id") UUID id);
}
