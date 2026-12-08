package br.com.arenadev.realtime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.adapter.NativeWebSocketSession;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.SessionLimitExceededException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class SessionRealtimeGateway {
    private final Map<UUID, Set<WebSocketSession>> sessions = new ConcurrentHashMap<>();
    private final Map<UUID, Map<UUID, Set<WebSocketSession>>> participantSockets = new ConcurrentHashMap<>();
    private final Map<UUID, Set<WebSocketSession>> projectorSockets = new ConcurrentHashMap<>();
    private final Map<UUID, Set<WebSocketSession>> teacherSockets = new ConcurrentHashMap<>();
    // Outbound side of every socket. A phone that stops reading must not stall
    // the broadcast loop for the whole class: concurrent sends are buffered by
    // the decorator, the container's blocking send gives up after
    // SEND_TIME_LIMIT, and a socket over either limit is closed. The client
    // reconnects and reconciles through the runtime snapshot.
    // Keyed by the socket itself (identity), never by getId(): ids are an
    // implementation detail and absent on test doubles.
    private final Map<WebSocketSession, ConcurrentWebSocketSessionDecorator> outbound = new ConcurrentHashMap<>();
    private final Map<WebSocketSession, Instant> lastSeen = new ConcurrentHashMap<>();
    static final String ATTR_PARTICIPANT_AUTHORIZATION = "arena.participantAuthorization";
    static final String ATTR_PROJECTOR_AUTHORIZATION = "arena.projectorAuthorization";
    static final String ATTR_TEACHER_AUTHORIZATION = "arena.teacherAuthorization";
    static final Duration SEND_TIME_LIMIT = Duration.ofSeconds(3);
    static final int SEND_BUFFER_LIMIT_BYTES = 512 * 1024;
    /** Clients ping every 25 s; two missed pings mean a half-open connection. */
    static final Duration IDLE_LIMIT = Duration.ofSeconds(60);
    private static final String TOMCAT_BLOCKING_SEND_TIMEOUT = "org.apache.tomcat.websocket.BLOCKING_SEND_TIMEOUT";
    private static final Logger log = LoggerFactory.getLogger(SessionRealtimeGateway.class);
    private final AtomicLong framesSent = new AtomicLong();
    private final AtomicLong closedSlow = new AtomicLong();
    private final AtomicLong closedIdle = new AtomicLong();
    private final JsonMapper json;

    public SessionRealtimeGateway(JsonMapper json) {
        this.json = json;
    }

    public void register(UUID sessionId, WebSocketSession socket) {
        addSocket(sessions, sessionId, socket);
    }


    public void registerTeacher(UUID sessionId, WebSocketSession socket) {
        register(sessionId, socket);
        addSocket(teacherSockets, sessionId, socket);
    }

    public void registerProjector(UUID sessionId, WebSocketSession socket) {
        addSocket(projectorSockets, sessionId, socket);
    }

    public int registerParticipant(UUID sessionId, UUID participantId, WebSocketSession socket) {
        register(sessionId, socket);
        int[] count = {0};
        participantSockets.compute(sessionId, (id, existing) -> {
            var byParticipant = existing == null
                    ? new ConcurrentHashMap<UUID, Set<WebSocketSession>>() : existing;
            var sockets = byParticipant.computeIfAbsent(participantId, ignored -> ConcurrentHashMap.newKeySet());
            sockets.add(socket);
            count[0] = sockets.size();
            return byParticipant;
        });
        return count[0];
    }

    public int unregisterParticipant(UUID sessionId, UUID participantId, WebSocketSession socket) {
        int[] count = {0};
        participantSockets.computeIfPresent(sessionId, (id, byParticipant) -> {
            var sockets = byParticipant.get(participantId);
            if (sockets != null) {
                sockets.remove(socket);
                count[0] = sockets.size();
                if (sockets.isEmpty()) byParticipant.remove(participantId);
            }
            return byParticipant.isEmpty() ? null : byParticipant;
        });
        return count[0];
    }

    /** Called under the handler's presence lock. Old rotated tokens cannot
     * keep the current credential marked online after its last socket closes. */
    boolean hasOpenSocketForCredential(UUID sessionId, UUID participantId, String token) {
        return participantSockets.getOrDefault(sessionId, Map.of())
                .getOrDefault(participantId, Set.of()).stream()
                .anyMatch(socket -> socket.isOpen()
                        && token.equals(socket.getAttributes().get(SessionSocketHandler.ATTR_TOKEN)));
    }

    private static void addSocket(Map<UUID, Set<WebSocketSession>> registry, UUID sessionId, WebSocketSession socket) {
        registry.compute(sessionId, (id, existing) -> {
            var sockets = existing == null ? ConcurrentHashMap.<WebSocketSession>newKeySet() : existing;
            sockets.add(socket);
            return sockets;
        });
    }

    private static void removeSocket(Map<UUID, Set<WebSocketSession>> registry, UUID sessionId, WebSocketSession socket) {
        registry.computeIfPresent(sessionId, (id, sockets) -> {
            sockets.remove(socket);
            return sockets.isEmpty() ? null : sockets;
        });
    }

    public void unregister(UUID sessionId, WebSocketSession socket) {
        removeSocket(sessions, sessionId, socket);
    }

    public void unregisterTeacher(UUID sessionId, WebSocketSession socket) {
        removeSocket(teacherSockets, sessionId, socket);
    }

    public void unregisterProjector(UUID sessionId, WebSocketSession socket) {
        removeSocket(projectorSockets, sessionId, socket);
    }

    public void broadcast(UUID sessionId, String type, Object payload) {
        String body = encode(sessionId, type, payload);

        Set<WebSocketSession> sockets = sessions.getOrDefault(sessionId, Set.of());
        for (WebSocketSession socket : sockets) {
            // A terminal event contains only the already-known session id, not teacher data.
            // It remains deliverable after the session ceases to authorize participant traffic.
            if ("SESSION_FINISHED".equals(type) && socket.getAttributes().containsKey(ATTR_PARTICIPANT_AUTHORIZATION)) {
                try {
                    send(socket, json.writeValueAsString(new RealtimeEvent(type, sessionId, Instant.now().toString(),
                            Map.of("sessionId", sessionId))), true);
                } catch (Exception error) {
                    close(socket, CloseStatus.POLICY_VIOLATION);
                }
            } else send(socket, body);
        }
    }

    public void broadcastAfterCommit(UUID sessionId, String type, Object payload) {
        afterCommit(() -> broadcast(sessionId, type, payload));
    }

    public void broadcastTeachers(UUID sessionId, String type, Object payload) {
        broadcastTo(teacherSockets.getOrDefault(sessionId, Set.of()), sessionId, type, payload);
    }

    public void broadcastTeachersAfterCommit(UUID sessionId, String type, Object payload) {
        afterCommit(() -> broadcastTeachers(sessionId, type, payload));
    }

    public void broadcastParticipants(UUID sessionId, String type, Object payload) {
        Map<UUID, Set<WebSocketSession>> byParticipant = participantSockets.get(sessionId);
        if (byParticipant == null) return;
        // The audience shares the same event, but authorization remains per socket.
        // Encode once, independent of the number of participants/devices.
        String body = encode(sessionId, type, payload);
        for (Set<WebSocketSession> sockets : byParticipant.values()) {
            broadcastEncoded(sockets, sessionId, type, body);
        }
    }

    public void broadcastParticipantsAfterCommit(UUID sessionId, String type, Object payload) {
        afterCommit(() -> broadcastParticipants(sessionId, type, payload));
    }

    public void broadcastProjectors(UUID sessionId, String type, Object payload) {
        broadcastTo(projectorSockets.getOrDefault(sessionId, Set.of()), sessionId, type, payload);
    }

    public void broadcastProjectorsAfterCommit(UUID sessionId, String type, Object payload) {
        afterCommit(() -> broadcastProjectors(sessionId, type, payload));
    }

    private String encode(UUID sessionId, String type, Object payload) {
        RealtimeEvent event = new RealtimeEvent(type, sessionId, Instant.now().toString(), payload);
        try {
            return json.writeValueAsString(event);
        } catch (Exception error) {
            throw new IllegalStateException("Falha ao serializar evento em tempo real.", error);
        }
    }

    private void broadcastTo(Set<WebSocketSession> sockets, UUID sessionId, String type, Object payload) {
        broadcastEncoded(sockets, sessionId, type, encode(sessionId, type, payload));
    }

    private void broadcastEncoded(Set<WebSocketSession> sockets, UUID sessionId, String type, String body) {
        for (WebSocketSession socket : sockets) {
            // Terminal notification is intentionally minimal, including on a
            // projector whose code is no longer valid after session finish.
            if ("SESSION_FINISHED".equals(type) && socket.getAttributes().containsKey(ATTR_PROJECTOR_AUTHORIZATION)) {
                try {
                    send(socket, json.writeValueAsString(new RealtimeEvent(type, sessionId,
                            Instant.now().toString(), Map.of("sessionId", sessionId))), true);
                } catch (Exception error) {
                    close(socket, CloseStatus.POLICY_VIOLATION);
                }
            } else send(socket, body);
        }
    }

    private void afterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            action.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                action.run();
            }
        });
    }

    public void send(WebSocketSession socket, String type, UUID sessionId, Object payload) {
        try {
            send(socket, json.writeValueAsString(new RealtimeEvent(type, sessionId, java.time.Instant.now().toString(), payload)));
        } catch (Exception error) {
            throw new IllegalStateException("Falha ao serializar evento em tempo real.", error);
        }
    }

    private void send(WebSocketSession socket, String body) { send(socket,body,false); }

    private void send(WebSocketSession socket, String body, boolean terminal) {
        if (!socket.isOpen()) {
            release(socket);
            return;
        }
        boolean projector = socket.getAttributes().containsKey(ATTR_PROJECTOR_AUTHORIZATION);
        boolean teacher = socket.getAttributes().containsKey(ATTR_TEACHER_AUTHORIZATION);
        Object authorization = socket.getAttributes().get(teacher ? ATTR_TEACHER_AUTHORIZATION : projector
                ? ATTR_PROJECTOR_AUTHORIZATION : ATTR_PARTICIPANT_AUTHORIZATION);
        if ((!terminal || teacher) && authorization instanceof java.util.function.BooleanSupplier verifier) {
            boolean allowed;
            try { allowed = verifier.getAsBoolean(); } catch (RuntimeException unavailable) { allowed = false; }
            if (!allowed) {
                close(socket, CloseStatus.POLICY_VIOLATION.withReason(projector
                        ? "Código do projetor inválido." : teacher
                        ? "Sessão docente encerrada." : "Credencial de participante inválida."));
                return;
            }
        }
        try {
            outbound.computeIfAbsent(socket, SessionRealtimeGateway::decorate)
                    .sendMessage(new TextMessage(body));
            framesSent.incrementAndGet();
        } catch (SessionLimitExceededException slow) {
            closedSlow.incrementAndGet();
            log.info("realtime closing slow socket session={} reason={}",
                    socket.getAttributes().get("arena.sessionId"), slow.getMessage());
            close(socket, CloseStatus.SESSION_NOT_RELIABLE);
        } catch (IllegalStateException closedDuringSend) {
            // Tomcat can close the native session between isOpen() and
            // decoration/send. Never abort the rest of a class broadcast.
            // Unexpected IllegalStateException on a live socket is not hidden.
            if (socket.isOpen()) throw closedDuringSend;
            release(socket);
        } catch (IOException ignored) {
            // A desconexão será tratada no ciclo do WebSocket.
        }
    }

    private static ConcurrentWebSocketSessionDecorator decorate(WebSocketSession socket) {
        if (socket instanceof NativeWebSocketSession nativeSocket
                && nativeSocket.getNativeSession() instanceof jakarta.websocket.Session container) {
            container.getUserProperties().put(TOMCAT_BLOCKING_SEND_TIMEOUT, SEND_TIME_LIMIT.toMillis());
        }
        return new ConcurrentWebSocketSessionDecorator(
                socket,
                (int) SEND_TIME_LIMIT.toMillis(),
                SEND_BUFFER_LIMIT_BYTES,
                ConcurrentWebSocketSessionDecorator.OverflowStrategy.TERMINATE
        );
    }

    /** Records inbound activity (any frame, including PING). */
    public void touch(WebSocketSession socket) {
        lastSeen.put(socket, Instant.now());
        outbound.computeIfAbsent(socket, SessionRealtimeGateway::decorate);
    }

    /** Forgets a socket once it is closed. */
    public void release(WebSocketSession socket) {
        lastSeen.remove(socket);
        outbound.remove(socket);
    }

    /** Closes sockets with no inbound frame since {@code now - IDLE_LIMIT}; returns how many. */
    public int closeIdle(Instant now) {
        Instant cutoff = now.minus(IDLE_LIMIT);
        int closed = 0;
        for (Map.Entry<WebSocketSession, Instant> entry : lastSeen.entrySet()) {
            if (!entry.getValue().isBefore(cutoff)) continue;
            WebSocketSession socket = entry.getKey();
            release(socket);
            close(socket, CloseStatus.SESSION_NOT_RELIABLE);
            closed++;
        }
        if (closed > 0) {
            closedIdle.addAndGet(closed);
            log.info("realtime closed {} idle socket(s)", closed);
        }
        return closed;
    }

    private void close(WebSocketSession socket, CloseStatus status) {
        try {
            if (socket.isOpen()) socket.close(status);
        } catch (IOException ignored) {
            // Already gone; afterConnectionClosed releases the registrations.
        }
    }

    /** Live counts for the teacher diagnostics view; no personal data. */
    public Diagnostics diagnostics(UUID sessionId) {
        Map<UUID, Set<WebSocketSession>> byParticipant = participantSockets.getOrDefault(sessionId, Map.of());
        int participantSocketsCount = byParticipant.values().stream().mapToInt(Set::size).sum();
        return new Diagnostics(
                teacherSockets.getOrDefault(sessionId, Set.of()).size(),
                byParticipant.size(),
                participantSocketsCount,
                projectorSockets.getOrDefault(sessionId, Set.of()).size(),
                framesSent.get(),
                closedSlow.get(),
                closedIdle.get()
        );
    }

    public record Diagnostics(
            int teacherSockets,
            int connectedParticipants,
            int participantSockets,
            int projectorSockets,
            long framesSentSinceStart,
            long slowSocketsClosedSinceStart,
            long idleSocketsClosedSinceStart
    ) {}

    public record RealtimeEvent(String type, UUID sessionId, String occurredAt, Object payload) {}
}
