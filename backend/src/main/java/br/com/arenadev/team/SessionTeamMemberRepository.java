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
    /** One statement: membership, active session and ledger are read from the same DB snapshot.
     * Never select other teams or participant identities for the private learner view. */
    @Query(value = """
            select t.name as name, t.color_key as "colorKey", t.shape_key as "shapeKey",
                   coalesce((select sum(e.points) from score_events e
                             where e.session_id = m.session_id and e.team_id = t.id), 0) as score
            from session_team_members m
            join session_teams t on t.id = m.team_id and t.session_id = m.session_id
            join class_sessions s on s.id = m.session_id and s.status = 'ACTIVE'
            where m.session_id = :sessionId and m.participant_id = :participantId
              and t.archived_at is null
            """, nativeQuery = true)
    Optional<OwnTeamProjection> findOwnTeam(
            @Param("sessionId") UUID sessionId, @Param("participantId") UUID participantId);

    interface OwnTeamProjection {
        String getName();
        String getColorKey();
        String getShapeKey();
        long getScore();
    }
}
