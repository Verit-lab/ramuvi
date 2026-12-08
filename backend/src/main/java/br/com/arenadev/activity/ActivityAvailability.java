package br.com.arenadev.activity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

/** One explicit publication per activity in MVP; no automatic re-publication. */
@Entity
@Table(name = "activity_availability")
public class ActivityAvailability {
    @Id @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "activity_id", nullable = false, unique = true)
    private Activity activity;
    @Column(name = "published_at", nullable = false, updatable = false)
    private Instant publishedAt;
    @Column(name = "opens_at", updatable = false)
    private Instant opensAt;
    @Column(name = "closes_at", updatable = false)
    private Instant closesAt;
    @Column(name = "revoked_at")
    private Instant revokedAt;
    @Column(name = "published_by", nullable = false, updatable = false, length = 180)
    private String publishedBy;
    @Column(name = "revoked_by", length = 180)
    private String revokedBy;
    @Version
    private long version;

    protected ActivityAvailability() {}

    public ActivityAvailability(Activity activity, Instant now, Instant opensAt, Instant closesAt, String actor) {
        new ActivityAvailabilityWindow(activity.getId(), now, opensAt, closesAt, null);
        this.activity = activity;
        this.publishedAt = now;
        this.opensAt = opensAt;
        this.closesAt = closesAt;
        this.publishedBy = actor;
    }

    public ActivityAvailabilityWindow window() {
        return new ActivityAvailabilityWindow(activity.getId(), publishedAt, opensAt, closesAt, revokedAt);
    }
    public long getVersion() { return version; }

    public void revoke(Instant now, String actor) {
        if (revokedAt != null) return;
        new ActivityAvailabilityWindow(activity.getId(), publishedAt, opensAt, closesAt, now);
        revokedAt = now;
        revokedBy = actor;
    }
}
