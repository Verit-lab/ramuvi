package br.com.arenadev.activity;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Temporal contract for a trusted, server-loaded availability. No persistence or
 * publication operation is introduced by this value object.
 */
public record ActivityAvailabilityWindow(UUID activityId, Instant publishedAt, Instant opensAt,
                                         Instant closesAt, Instant revokedAt) {
    public enum State { DRAFT, SCHEDULED, AVAILABLE, CLOSED, REVOKED }

    public ActivityAvailabilityWindow {
        Objects.requireNonNull(activityId);
        if (opensAt != null && closesAt != null && !opensAt.isBefore(closesAt)) {
            throw new IllegalArgumentException("A abertura deve anteceder o encerramento.");
        }
        if (publishedAt != null && closesAt != null && !publishedAt.isBefore(closesAt)) {
            throw new IllegalArgumentException("A publicação deve anteceder o encerramento.");
        }
        if (revokedAt != null && (publishedAt == null || revokedAt.isBefore(publishedAt))) {
            throw new IllegalArgumentException("Retirada inválida.");
        }
    }

    public State stateAt(Instant now) {
        Objects.requireNonNull(now);
        if (revokedAt != null) return State.REVOKED;
        if (publishedAt == null || now.isBefore(publishedAt)) return State.DRAFT;
        if (closesAt != null && !now.isBefore(closesAt)) return State.CLOSED;
        if (opensAt != null && now.isBefore(opensAt)) return State.SCHEDULED;
        return State.AVAILABLE;
    }

    /** For a NEW async attempt only; existing persisted deadlines are never recomputed. */
    public Instant newAttemptDeadline(Instant now, Integer individualMinutes) {
        if (stateAt(now) != State.AVAILABLE) throw new IllegalStateException("Atividade indisponível.");
        if (individualMinutes != null && individualMinutes <= 0) {
            throw new IllegalArgumentException("Tempo individual inválido.");
        }
        Instant individual = individualMinutes == null ? null : now.plusSeconds(individualMinutes * 60L);
        if (individual == null) return closesAt;
        return closesAt != null && closesAt.isBefore(individual) ? closesAt : individual;
    }
}
