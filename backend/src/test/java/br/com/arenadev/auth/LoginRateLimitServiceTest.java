package br.com.arenadev.auth;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

class LoginRateLimitServiceTest {
    @Test
    void blocksAfterConfiguredFailuresAndAllowsAgainAfterBlock() {
        MutableClock clock = new MutableClock(Instant.parse("2026-09-09T18:00:00Z"));
        LoginRateLimitService service = new LoginRateLimitService(
                3,
                Duration.ofMinutes(1),
                Duration.ofMinutes(5),
                clock
        );
        String key = "127.0.0.1|teacher";

        assertThat(service.beforeAttempt(key).allowed()).isTrue();
        service.recordFailure(key);
        service.recordFailure(key);
        assertThat(service.beforeAttempt(key).allowed()).isTrue();

        service.recordFailure(key);
        var blocked = service.beforeAttempt(key);
        assertThat(blocked.allowed()).isFalse();
        assertThat(blocked.retryAfterSeconds()).isEqualTo(300);

        clock.advance(Duration.ofMinutes(5));
        assertThat(service.beforeAttempt(key).allowed()).isTrue();
    }

    @Test
    void successClearsPreviousFailuresAndWindowExpirationResetsCounter() {
        MutableClock clock = new MutableClock(Instant.parse("2026-09-09T18:00:00Z"));
        LoginRateLimitService service = new LoginRateLimitService(
                2,
                Duration.ofSeconds(30),
                Duration.ofMinutes(1),
                clock
        );
        String key = "127.0.0.1|teacher";

        service.recordFailure(key);
        service.recordSuccess(key);
        service.recordFailure(key);
        assertThat(service.beforeAttempt(key).allowed()).isTrue();

        clock.advance(Duration.ofSeconds(31));
        assertThat(service.beforeAttempt(key).allowed()).isTrue();
        service.recordFailure(key);
        assertThat(service.beforeAttempt(key).allowed()).isTrue();
    }

    @Test
    void lateFailureAfterShortBlockStartsFreshWindow() {
        MutableClock clock = new MutableClock(Instant.parse("2026-09-09T18:00:00Z"));
        LoginRateLimitService service = new LoginRateLimitService(2, Duration.ofMinutes(5), Duration.ofSeconds(10), clock);
        service.recordFailure("key");
        service.recordFailure("key");
        assertThat(service.beforeAttempt("key").allowed()).isFalse();
        clock.advance(Duration.ofSeconds(10));
        // A request admitted before the previous block may complete after expiry.
        service.recordFailure("key");
        assertThat(service.beforeAttempt("key").allowed()).isTrue();
        service.recordFailure("key");
        assertThat(service.beforeAttempt("key").allowed()).isFalse();
    }

    @Test
    void concurrentFailuresAreCountedAndExpiredCleanupDoesNotDeadlock() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-09-09T18:00:00Z"));
        LoginRateLimitService service = new LoginRateLimitService(32, Duration.ofMinutes(1), Duration.ofSeconds(30), clock);
        for (int i = 0; i < 1100; i++) service.recordFailure("expired-" + i);
        for (int i = 0; i < 32; i++) service.recordFailure("shared");
        clock.advance(Duration.ofMinutes(2));
        var start = new CountDownLatch(1);
        // Daemon workers ensure a failing timeout cannot strand the Maven process.
        var executor = Executors.newFixedThreadPool(8, task -> { var t = new Thread(task); t.setDaemon(true); return t; });
        try {
            var tasks = IntStream.range(0, 32).mapToObj(i -> executor.submit(() -> {
                start.await();
                service.beforeAttempt("shared");
                service.beforeAttempt("expired-" + i);
                service.recordFailure("shared");
                return null;
            })).toList();
            start.countDown();
            for (var task : tasks) task.get(10, TimeUnit.SECONDS);
            assertThat(service.beforeAttempt("shared").allowed()).isFalse();
            assertThat(service.beforeAttempt("other").allowed()).isTrue();
        } finally {
            executor.shutdownNow();
        }
    }

    private static final class MutableClock extends Clock {
        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        void advance(Duration duration) {
            instant = instant.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
