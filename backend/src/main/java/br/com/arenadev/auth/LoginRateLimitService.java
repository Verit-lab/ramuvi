package br.com.arenadev.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class LoginRateLimitService {
    private static final int CLEANUP_THRESHOLD = 1024;

    private final int maxFailures;
    private final Duration window;
    private final Duration blockDuration;
    private final Clock clock;
    private final Map<String, AttemptBucket> buckets = new ConcurrentHashMap<>();

    public LoginRateLimitService(int maxFailures, Duration window, Duration blockDuration, Clock clock) {
        if (maxFailures < 1) throw new IllegalArgumentException("maxFailures deve ser positivo.");
        if (window == null || window.isZero() || window.isNegative()) {
            throw new IllegalArgumentException("window deve ser positiva.");
        }
        if (blockDuration == null || blockDuration.isZero() || blockDuration.isNegative()) {
            throw new IllegalArgumentException("blockDuration deve ser positiva.");
        }
        this.maxFailures = maxFailures;
        this.window = window;
        this.blockDuration = blockDuration;
        this.clock = clock;
    }

    public Decision beforeAttempt(String key) {
        Instant now = clock.instant();
        cleanupIfNeeded(now);
        AttemptBucket bucket = buckets.computeIfPresent(key,
                (ignored, current) -> expired(current, now) ? null : current);
        if (bucket != null && bucket.blockedUntil() != null) {
            return Decision.deny(secondsUntil(now, bucket.blockedUntil()));
        }
        return Decision.permit();
    }

    public void recordFailure(String key) {
        Instant now = clock.instant();
        buckets.compute(key, (ignored, current) -> {
            if (current != null && current.blockedUntil() != null && !expired(current, now)) return current;
            boolean reset = current == null || expired(current, now);
            Instant startedAt = reset ? now : current.windowStartedAt();
            int failures = reset ? 1 : current.failures() + 1;
            return new AttemptBucket(startedAt, failures,
                    failures >= maxFailures ? now.plus(blockDuration) : null);
        });
    }

    public void recordSuccess(String key) {
        buckets.remove(key);
    }

    private void cleanupIfNeeded(Instant now) {
        if (buckets.size() < CLEANUP_THRESHOLD) return;
        // Compare-and-remove the immutable snapshot; never delete a newer failure.
        buckets.forEach((key, bucket) -> {
            if (expired(bucket, now)) buckets.remove(key, bucket);
        });
    }

    private boolean expired(AttemptBucket bucket, Instant now) {
        return bucket.blockedUntil() != null
                ? !now.isBefore(bucket.blockedUntil())
                : !now.isBefore(bucket.windowStartedAt().plus(window));
    }

    private static long secondsUntil(Instant now, Instant until) {
        long seconds = Duration.between(now, until).getSeconds();
        return Math.max(1, seconds);
    }

    // Immutable per-key state, changed only by the ConcurrentHashMap operation.
    private record AttemptBucket(Instant windowStartedAt, int failures, Instant blockedUntil) {}

    public record Decision(boolean allowed, long retryAfterSeconds) {
        static Decision permit() { return new Decision(true, 0); }
        static Decision deny(long retryAfterSeconds) { return new Decision(false, retryAfterSeconds); }
    }
}
