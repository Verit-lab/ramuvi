package br.com.arenadev.activity;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ActivityQuestionRepository extends JpaRepository<ActivityQuestion, UUID> {
    @org.springframework.data.jpa.repository.Query("select q.activity.id from ActivityQuestion q where q.id=:id")
    java.util.Optional<UUID> findActivityId(@org.springframework.data.repository.query.Param("id") UUID id);

    List<ActivityQuestion> findByActivityIdOrderByPositionAsc(UUID activityId);
}
