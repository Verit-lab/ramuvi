package br.com.arenadev.content;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface LearningResourceRepository extends JpaRepository<LearningResource, UUID> {
    List<LearningResource> findByClassroomIdOrderByUpdatedAtDesc(UUID classroomId);
    List<LearningResource> findByLibraryVisibleTrueOrderByUpdatedAtDesc();
    List<LearningResource> findByArchivedAtIsNotNullOrderByUpdatedAtDesc();
    /** Classroom copies derived from one Library material (v0.13.1 structured Journeys). */
    List<LearningResource> findBySourceReferenceStartingWith(String prefix);

    /**
     * Reads a material with a shared row lock (PostgreSQL {@code FOR SHARE}) until the end of the
     * transaction. Used when a Journey is materialized from it (ADR-0084): a concurrent edit or
     * archive waits for the materialization to commit, and a materialization that waited reads
     * the committed revision — the validated revision is exactly the snapshotted one.
     */
    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select resource from LearningResource resource where resource.id = :id")
    java.util.Optional<LearningResource> findByIdForShare(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select resource from LearningResource resource where resource.id = :id")
    java.util.Optional<LearningResource> findByIdForUpdate(@Param("id") UUID id);

    @Query("""
            select resource from LearningResource resource
            where resource.libraryVisible = true
              and (lower(resource.title) like lower(concat('%', :query, '%'))
                or lower(coalesce(resource.summary, '')) like lower(concat('%', :query, '%')))
            order by resource.updatedAt desc
            """)
    List<LearningResource> searchLibrary(@Param("query") String query);

    @Query("select case when count(stage) > 0 then true else false end from JourneyStage stage where stage.learningResource.id = :resourceId")
    boolean isReferencedByJourneyStage(@Param("resourceId") UUID resourceId);
}
