package br.com.arenadev.team;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SessionTeamMemberRepository extends JpaRepository<SessionTeamMember, SessionTeamMember.Key> {
    @Query("""
            select member
            from SessionTeamMember member
            join fetch member.team team
            where member.id.sessionId = :sessionId
            """)
    List<SessionTeamMember> findBySessionId(@Param("sessionId") UUID sessionId);

    @Query("""
            select member.team
            from SessionTeamMember member
            where member.id.sessionId = :sessionId
              and member.id.participantId = :participantId
              and member.team.archivedAt is null
            """)
    Optional<SessionTeam> findActiveTeam(
            @Param("sessionId") UUID sessionId,
            @Param("participantId") UUID participantId
    );
}
