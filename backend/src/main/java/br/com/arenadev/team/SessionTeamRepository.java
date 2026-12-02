package br.com.arenadev.team;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SessionTeamRepository extends JpaRepository<SessionTeam, UUID> {
    List<SessionTeam> findBySessionIdAndArchivedAtIsNullOrderByPositionAsc(UUID sessionId);
    List<SessionTeam> findBySessionIdOrderByPositionAsc(UUID sessionId);
}
