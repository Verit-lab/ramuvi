package br.com.arenadev.team;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/** ADR-0099: um participante pertence a no máximo uma equipe por aula (PK session_id + participant_id). */
@Entity
@Table(name = "session_team_members")
public class SessionTeamMember {
    @EmbeddedId
    private Key id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private SessionTeam team;

    @Column(name = "assigned_at", nullable = false)
    private Instant assignedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);

    protected SessionTeamMember() {
    }

    public SessionTeamMember(UUID sessionId, UUID participantId, SessionTeam team) {
        if (sessionId == null || participantId == null || team == null) {
            throw new IllegalArgumentException("Membro de equipe incompleto.");
        }
        if (team.getSession() != null && team.getSession().getId() != null
                && !team.getSession().getId().equals(sessionId)) {
            throw new IllegalArgumentException("Equipe não pertence à aula informada.");
        }
        this.id = new Key(sessionId, participantId);
        this.team = team;
    }

    public void moveTo(SessionTeam next) {
        if (next == null || !next.getSession().getId().equals(id.sessionId)) {
            throw new IllegalArgumentException("Equipe não pertence à aula informada.");
        }
        this.team = next;
        this.assignedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
    }

    public UUID getSessionId() { return id.sessionId; }
    public UUID getParticipantId() { return id.participantId; }
    public SessionTeam getTeam() { return team; }
    public Instant getAssignedAt() { return assignedAt; }

    @Embeddable
    public static class Key implements Serializable {
        @Column(name = "session_id", nullable = false)
        private UUID sessionId;

        @Column(name = "participant_id", nullable = false)
        private UUID participantId;

        protected Key() {
        }

        public Key(UUID sessionId, UUID participantId) {
            this.sessionId = sessionId;
            this.participantId = participantId;
        }

        @Override
        public boolean equals(Object other) {
            return other instanceof Key key
                    && sessionId.equals(key.sessionId)
                    && participantId.equals(key.participantId);
        }

        @Override
        public int hashCode() {
            return 31 * sessionId.hashCode() + participantId.hashCode();
        }
    }
}
