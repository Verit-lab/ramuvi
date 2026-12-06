package br.com.arenadev.session;

import br.com.arenadev.shared.InternalFailureLog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.UUID;

/** Closes forgotten live classes independently of the teacher browser and HTTP login. */
@Component
public class LiveSessionExpirySweep {
    private static final Logger log = LoggerFactory.getLogger(LiveSessionExpirySweep.class);
    private final ClassSessionRepository sessions;
    private final SessionService service;

    public LiveSessionExpirySweep(ClassSessionRepository sessions, SessionService service) {
        this.sessions = sessions;
        this.service = service;
    }

    @Scheduled(fixedDelay = 15_000, initialDelay = 15_000)
    public void sweep() {
        Instant now = Instant.now();
        for (UUID id : sessions.findExpiredIds(SessionStatus.ACTIVE,
                now.minus(SessionService.MAX_LIVE_DURATION), PageRequest.of(0, 100))) {
            try {
                service.expireIfDue(id, now);
            } catch (RuntimeException error) {
                InternalFailureLog.warn(log, "Não foi possível encerrar sessão ao vivo vencida " + id, error);
            }
        }
    }
}
