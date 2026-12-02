package br.com.arenadev.team;

import br.com.arenadev.session.ClassSession;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/**
 * ADR-0099: equipe de uma aula. A identidade visual (cor + forma) nunca depende só da cor;
 * equipes arquivadas permanecem para preservar o instantâneo gravado no ledger de XP.
 */
@Entity
@Table(name = "session_teams")
public class SessionTeam {
    public static final int NAME_MAX_LENGTH = 40;

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "session_id", nullable = false)
    private ClassSession session;

    @Column(nullable = false, length = NAME_MAX_LENGTH)
    private String name;

    @Column(name = "color_key", nullable = false, length = 20)
    private String colorKey;

    @Column(name = "shape_key", nullable = false, length = 20)
    private String shapeKey;

    @Column(nullable = false)
    private int position;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now().truncatedTo(ChronoUnit.MICROS);

    @Column(name = "archived_at")
    private Instant archivedAt;

    protected SessionTeam() {
    }

    public SessionTeam(ClassSession session, String name, TeamIdentity identity, int position) {
        if (session == null || identity == null) {
            throw new IllegalArgumentException("Equipe exige aula e identidade visual.");
        }
        if (position < 0) throw new IllegalArgumentException("Posição da equipe inválida.");
        this.session = session;
        this.name = normalizeName(name);
        this.colorKey = identity.color().key();
        this.shapeKey = identity.shape().key();
        this.position = position;
    }

    public static String normalizeName(String value) {
        String normalized = value == null ? "" : value.strip().replaceAll("\\s+", " ");
        if (normalized.isEmpty() || normalized.length() > NAME_MAX_LENGTH) {
            throw new IllegalArgumentException("O nome da equipe deve ter entre 1 e 40 caracteres.");
        }
        return normalized;
    }

    public void rename(String value) {
        this.name = normalizeName(value);
    }

    public void changeIdentity(TeamIdentity identity) {
        if (identity == null) throw new IllegalArgumentException("Identidade da equipe incompleta.");
        this.colorKey = identity.color().key();
        this.shapeKey = identity.shape().key();
    }

    public void archive() {
        if (archivedAt == null) archivedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
    }

    public UUID getId() { return id; }
    public ClassSession getSession() { return session; }
    public String getName() { return name; }
    public String getColorKey() { return colorKey; }
    public String getShapeKey() { return shapeKey; }
    public TeamIdentity getIdentity() { return TeamIdentity.of(colorKey, shapeKey); }
    public int getPosition() { return position; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getArchivedAt() { return archivedAt; }
    public boolean isArchived() { return archivedAt != null; }
}
