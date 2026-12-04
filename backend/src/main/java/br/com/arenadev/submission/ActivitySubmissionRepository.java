
package br.com.arenadev.submission;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.domain.Pageable;
import java.time.Instant;
import jakarta.persistence.LockModeType;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface ActivitySubmissionRepository extends JpaRepository<ActivitySubmission, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select submission from ActivitySubmission submission where submission.id = :id")
    Optional<ActivitySubmission> findLocked(@Param("id") UUID id);

    /** Scope precheck that does not put a (soon stale) attempt in the persistence context. */
    @Query("select s.activity.id from ActivitySubmission s where s.id = :id")
    Optional<UUID> findActivityIdOfAttempt(@Param("id") UUID id);

    @Query("select s.id from ActivitySubmission s where s.status = :status and s.deadlineAt <= :now order by s.deadlineAt asc")
    List<UUID> findExpiredIds(@Param("status") ActivitySubmissionStatus status,
                             @Param("now") Instant now, Pageable pageable);

    @Query("select s.id from ActivitySubmission s where s.activity.id=:activityId order by s.id")
    List<UUID> findActivityAttemptIds(@Param("activityId") UUID activityId);

    @Query("select s.id from ActivitySubmission s where s.activity.id = :activityId and s.source = br.com.arenadev.submission.SubmissionSource.ARENA and s.status in (br.com.arenadev.submission.ActivitySubmissionStatus.SUBMITTED, br.com.arenadev.submission.ActivitySubmissionStatus.UNDER_REVIEW) order by s.id")
    List<UUID> findPendingInternalIds(@Param("activityId") UUID activityId);

    /** Only actual submitted internal attempts in currently authorized classrooms. */
    @Query("""
            select s from ActivitySubmission s
            join fetch s.activity a
            join fetch s.enrollment e
            join fetch e.classroom c
            where e.student.id = :studentId and e.active = true and c.active = true
              and a.classroom.id = c.id
              and s.source = br.com.arenadev.submission.SubmissionSource.ARENA
              and s.submittedAt is not null
              and s.status <> br.com.arenadev.submission.ActivitySubmissionStatus.IN_PROGRESS
            order by s.submittedAt desc, s.id desc
            """)
    List<ActivitySubmission> findStudentHistory(@Param("studentId") UUID studentId, Pageable pageable);

    Optional<ActivitySubmission> findByActivityIdAndEnrollmentIdAndAttemptNumber(UUID activityId, UUID enrollmentId, int attemptNumber);
    List<ActivitySubmission> findByActivityIdOrderByUpdatedAtDesc(UUID activityId);
    boolean existsByActivityIdAndEnrollmentIdAndStatusIn(UUID activityId, UUID enrollmentId, Collection<ActivitySubmissionStatus> statuses);
    Optional<ActivitySubmission> findFirstByActivityIdAndEnrollmentIdAndStatusInOrderByUpdatedAtDesc(UUID activityId, UUID enrollmentId, Collection<ActivitySubmissionStatus> statuses);
}
