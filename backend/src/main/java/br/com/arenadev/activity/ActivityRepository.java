package br.com.arenadev.activity;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ActivityRepository extends JpaRepository<Activity, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Activity a where a.id=:id")
    java.util.Optional<Activity> findLocked(@org.springframework.data.repository.query.Param("id") UUID id);

    List<Activity> findByClassroomIdOrderByUpdatedAtDesc(UUID classroomId);
    boolean existsByClassroomId(UUID classroomId);

    @Query("select distinct a from Activity a join fetch a.classroom left join fetch a.questions")
    List<Activity> findAllWithQuestions();

    @Query(value = "select exists (select 1 from activity_submissions where activity_id=:activityId) or exists (select 1 from activity_questions q where q.activity_id=:activityId and (q.key_revision>0 or exists (select 1 from quiz_rounds r where r.question_id=q.id)))", nativeQuery = true)
    boolean hasLockedQuestions(UUID activityId);

    @Query(value = "select id from activities a where id in (:activityIds) and (exists (select 1 from activity_submissions s where s.activity_id=a.id) or exists (select 1 from activity_questions q where q.activity_id=a.id and (q.key_revision>0 or exists (select 1 from quiz_rounds r where r.question_id=q.id))))", nativeQuery = true)
    List<UUID> findIdsWithLockedQuestions(Collection<UUID> activityIds);

    @Query(value = "select exists (select 1 from activity_submissions where activity_id = :activityId)", nativeQuery = true)
    boolean hasSubmissions(UUID activityId);

    @Query(value = "select distinct activity_id from activity_submissions where activity_id in (:activityIds)", nativeQuery = true)
    List<UUID> findIdsWithSubmissions(Collection<UUID> activityIds);
}
