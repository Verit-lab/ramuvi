package br.com.arenadev.activity;

import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;

class ActivityAvailabilityWindowTest {
    private final UUID activity = UUID.randomUUID();
    private final Instant publication = Instant.parse("2026-12-03T12:00:00Z");
    private final Instant opening = publication.plusSeconds(3600);
    private final Instant closing = opening.plusSeconds(3600);

    @Test void statesAreDerivedFromServerTimeWithExclusiveClosing() {
        var window = new ActivityAvailabilityWindow(activity, publication, opening, closing, null);
        assertThat(window.stateAt(publication.minusNanos(1))).isEqualTo(ActivityAvailabilityWindow.State.DRAFT);
        assertThat(window.stateAt(publication)).isEqualTo(ActivityAvailabilityWindow.State.SCHEDULED);
        assertThat(window.stateAt(opening.minusNanos(1))).isEqualTo(ActivityAvailabilityWindow.State.SCHEDULED);
        assertThat(window.stateAt(opening)).isEqualTo(ActivityAvailabilityWindow.State.AVAILABLE);
        assertThat(window.stateAt(closing.minusNanos(1))).isEqualTo(ActivityAvailabilityWindow.State.AVAILABLE);
        assertThat(window.stateAt(closing)).isEqualTo(ActivityAvailabilityWindow.State.CLOSED);
        assertThat(new ActivityAvailabilityWindow(activity, null, opening, closing, null).stateAt(opening))
                .isEqualTo(ActivityAvailabilityWindow.State.DRAFT);
        assertThat(new ActivityAvailabilityWindow(activity, publication, opening, closing, opening).stateAt(opening))
                .isEqualTo(ActivityAvailabilityWindow.State.REVOKED);
    }

    @Test void newDeadlineUsesTheEarliestApplicableLimit() {
        var window = new ActivityAvailabilityWindow(activity, publication, opening, closing, null);
        assertThat(window.newAttemptDeadline(opening, 30)).isEqualTo(opening.plusSeconds(1800));
        assertThat(window.newAttemptDeadline(opening.plusSeconds(3500), 30)).isEqualTo(closing);
        assertThat(window.newAttemptDeadline(opening, null)).isEqualTo(closing);
        var unlimited = new ActivityAvailabilityWindow(activity, publication, null, null, null);
        assertThat(unlimited.newAttemptDeadline(opening, null)).isNull();
        assertThat(unlimited.newAttemptDeadline(opening, 15)).isEqualTo(opening.plusSeconds(900));
        assertThatThrownBy(() -> window.newAttemptDeadline(closing, 15)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> window.newAttemptDeadline(opening, 0)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test void invalidWindowsCannotBeConstructed() {
        assertThatThrownBy(() -> new ActivityAvailabilityWindow(activity, publication, closing, opening, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ActivityAvailabilityWindow(activity, closing, opening, closing, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ActivityAvailabilityWindow(activity, null, opening, closing, publication))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ActivityAvailabilityWindow(activity, publication, opening, closing, publication.minusSeconds(1)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
