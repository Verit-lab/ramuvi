package br.com.arenadev.realtime;

import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.stage.LiveStageService;
import br.com.arenadev.timer.SessionTimerService;
import br.com.arenadev.wordcloud.WordCloudService;
import br.com.arenadev.poll.PollService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.security.core.Authentication;

import java.net.URI;
import java.security.Principal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
public class SessionSocketHandler extends TextWebSocketHandler {
    // Connection lifecycle at INFO with ids only (never names): the evidence
    // for the classroom network gates (drops, reconnects, auth failures).
    private static final Logger log = LoggerFactory.getLogger(SessionSocketHandler.class);
    private static final String ATTR_SESSION_ID = "arena.sessionId";
    private static final String ATTR_PARTICIPANT_ID = "arena.participantId";
    static final String ATTR_TOKEN = "arena.participantToken";
    private static final String ATTR_PROJECTOR = "arena.projector";
    private static final String ATTR_RATE_WINDOW = "arena.rateWindow";
    private static final String ATTR_RATE_COUNT = "arena.rateCount";
    private static final int MAX_MESSAGES_PER_SECOND = 8;
    // A bounded registry of locks serializes local presence transitions, not
    // message delivery. This deployment has one backend instance.
    private final Object[] presenceLocks = java.util.stream.IntStream.range(0, 256)
            .mapToObj(ignored -> new Object()).toArray();

    private Object presenceLock(UUID sessionId, UUID participantId) {
        return presenceLocks[Math.floorMod(java.util.Objects.hash(sessionId, participantId), presenceLocks.length)];
    }

    private final SessionRealtimeGateway gateway;
    private final SessionJoinService joinService;
    private final BuzzerService buzzerService;
    private final SessionTimerService timerService;
    private final WordCloudService wordCloudService;
    private final PollService pollService;
    private final LiveStageService liveStageService;
    private final SessionRuntimeSnapshotService runtimeSnapshotService;
    private final JsonMapper json;

    public SessionSocketHandler(
            SessionRealtimeGateway gateway,
            SessionJoinService joinService,
            BuzzerService buzzerService,
            SessionTimerService timerService,
            WordCloudService wordCloudService,
            PollService pollService,
            LiveStageService liveStageService,
            SessionRuntimeSnapshotService runtimeSnapshotService,
            JsonMapper json
    ) {
        this.gateway = gateway;
        this.joinService = joinService;
        this.buzzerService = buzzerService;
        this.timerService = timerService;
        this.wordCloudService = wordCloudService;
        this.pollService = pollService;
        this.liveStageService = liveStageService;
        this.runtimeSnapshotService = runtimeSnapshotService;
        this.json = json;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession socket) throws Exception {
        UUID sessionId = resolveSessionId(socket.getUri());
        socket.getAttributes().put(ATTR_SESSION_ID, sessionId);
        gateway.touch(socket);

        if (isProjectorSocket(socket.getUri())) {
            gateway.send(socket, "AUTH_REQUIRED", sessionId, Map.of(
                    "message",
                    "Informe o código da sessão para abrir o modo projetor."
            ));
            return;
        }

        // O professor chega autenticado pela sessão HTTP; o aluno autentica no primeiro frame.
        // v0.12.7: a sessão HTTP precisa ter ROLE_TEACHER — uma conta de aluno (OIDC, ROLE_STUDENT)
        // também tem principal e não pode receber o canal docente (gabarito antes do reveal, nomes).
        if (isTeacher(socket.getPrincipal())) {
            if (!teacherSessionCurrent(socket)) {
                socket.close(CloseStatus.POLICY_VIOLATION.withReason("Sessão docente encerrada."));
                return;
            }
            gateway.registerTeacher(sessionId, socket);
            log.info("realtime connect role=TEACHER session={}", sessionId);
            sendTeacherState(socket, sessionId);
        } else {
            gateway.send(socket, "AUTH_REQUIRED", sessionId, Map.of("message", "Autentique o participante neste canal."));
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession socket, TextMessage message) {
        UUID sessionId = (UUID) socket.getAttributes().get(ATTR_SESSION_ID);
        if (sessionId == null || !socket.isOpen()) return;
        gateway.touch(socket);
        try {
            if (!isProjectorSocket(socket.getUri()) && isTeacher(socket.getPrincipal()) && !teacherSessionCurrent(socket)) {
                socket.close(CloseStatus.POLICY_VIOLATION.withReason("Sessão docente encerrada."));
                return;
            }
            String authenticatedToken = (String) socket.getAttributes().get(ATTR_TOKEN);
            if (authenticatedToken != null) {
                try {
                    joinService.validateParticipantToken(sessionId, authenticatedToken);
                } catch (RuntimeException revoked) {
                    rejectAuthentication(socket, sessionId, new IllegalArgumentException("Credencial de participante inválida."));
                    return;
                }
            }
            enforceRateLimit(socket);
            @SuppressWarnings("unchecked")
            Map<String, Object> payload = json.readValue(message.getPayload(), Map.class);
            String type = String.valueOf(payload.getOrDefault("type", ""));

            if ("AUTH_PROJECTOR".equals(type)) {
                try {
                    authenticateProjector(socket, sessionId, String.valueOf(payload.getOrDefault("code", "")));
                } catch (RuntimeException error) {
                    rejectAuthentication(socket, sessionId, error);
                }
                return;
            }
            if ("AUTH_PARTICIPANT".equals(type)) {
                try {
                    authenticateParticipant(socket, sessionId, String.valueOf(payload.getOrDefault("token", "")));
                } catch (RuntimeException error) {
                    rejectAuthentication(socket, sessionId, error);
                }
                return;
            }
            if ("PING".equals(type)) {
                gateway.send(socket, "PONG", sessionId, Map.of("at", Instant.now().toString()));
                return;
            }
            if ("OWN_TEAM_REQUEST".equals(type)) {
                UUID participantId = (UUID) socket.getAttributes().get(ATTR_PARTICIPANT_ID);
                if (authenticatedToken == null || participantId == null || isProjectorSocket(socket.getUri())) {
                    throw new IllegalArgumentException("Somente participantes autenticados podem consultar a própria equipe.");
                }
                // The token was validated above. Ignore all client-supplied identifiers.
                gateway.send(socket, "OWN_TEAM_STATE", sessionId, runtimeSnapshotService.ownTeam(sessionId, participantId));
                return;
            }
            if ("BUZZER_PRESS".equals(type)) {
                String token = (String) socket.getAttributes().get(ATTR_TOKEN);
                if (token == null) throw new IllegalArgumentException("Somente participantes identificados podem acionar o Buzzer.");
                buzzerService.press(sessionId, token);
                UUID participantId = (UUID) socket.getAttributes().get(ATTR_PARTICIPANT_ID);
                if (participantId != null) {
                    gateway.send(
                            socket,
                            "BUZZER_PARTICIPANT_STATE",
                            sessionId,
                            buzzerService.participantState(sessionId, participantId)
                    );
                }
                return;
            }
            if ("WORD_CLOUD_SUBMIT".equals(type)) {
                submitWordCloud(socket, sessionId, payload.get("words"));
                return;
            }
            if ("POLL_VOTE".equals(type)) {
                submitPollVote(socket, sessionId, payload.get("optionId"));
            }
        } catch (IllegalArgumentException error) {
            gateway.send(socket, "ERROR", sessionId, Map.of("message", error.getMessage() == null ? "Evento inválido." : error.getMessage()));
        } catch (org.springframework.web.server.ResponseStatusException error) {
            String messageText = error.getStatusCode().is4xxClientError() && error.getReason() != null
                    ? error.getReason() : "Não foi possível processar o evento.";
            gateway.send(socket, "ERROR", sessionId, Map.of("message", messageText));
        } catch (Exception error) {
            gateway.send(socket, "ERROR", sessionId, Map.of("message", "Mensagem em tempo real inválida."));
        }
    }

    private void authenticateProjector(WebSocketSession socket, UUID sessionId, String code) {
        if (!isProjectorSocket(socket.getUri())) {
            throw new IllegalArgumentException("Autenticação de projetor disponível apenas no canal público.");
        }
        if (Boolean.TRUE.equals(socket.getAttributes().get(ATTR_PROJECTOR))) return;

        SessionJoinService.PublicSessionView access = joinService.validateProjectorAccess(sessionId, code);
        synchronized (socket) {
            if (!socket.isOpen() || Boolean.TRUE.equals(socket.getAttributes().get(ATTR_PROJECTOR))) return;
            socket.getAttributes().put(SessionRealtimeGateway.ATTR_PROJECTOR_AUTHORIZATION,
                    (java.util.function.BooleanSupplier) () -> joinService.projectorCredentialCurrent(sessionId, access.code()));
            socket.getAttributes().put(ATTR_PROJECTOR, true);
            gateway.registerProjector(sessionId, socket);
            log.info("realtime connect role=PROJECTOR session={}", sessionId);
            gateway.send(
                    socket,
                    "RUNTIME_SNAPSHOT",
                    sessionId,
                    runtimeSnapshotService.projector(sessionId)
            );
            gateway.send(socket, "AUTH_OK", sessionId, Map.of(
                    "role", "PROJECTOR",
                    "code", access.code(),
                    "expiresAt", access.expiresAt().toString()
            ));
        }
    }

    private void authenticateParticipant(WebSocketSession socket, UUID sessionId, String token) {
        if (isProjectorSocket(socket.getUri()) || isTeacher(socket.getPrincipal())) {
            throw new IllegalArgumentException("Autenticação de participante disponível apenas no canal de participante.");
        }
        SessionJoinService.ParticipantConnectionView view;
        UUID participantId;
        synchronized (socket) {
            if (!socket.isOpen() || socket.getAttributes().get(ATTR_TOKEN) != null) return;
            SessionParticipant participant = joinService.validateParticipantToken(sessionId, token);
            participantId = participant.getId();
            synchronized (presenceLock(sessionId, participantId)) {
                // Recheck and persist before publishing the registration. The
                // same lock protects removal and the last-socket DB update.
                view = joinService.markConnected(sessionId, token);
                socket.getAttributes().put(SessionRealtimeGateway.ATTR_PARTICIPANT_AUTHORIZATION,
                        (java.util.function.BooleanSupplier) () -> joinService.credentialCurrent(sessionId, token));
                socket.getAttributes().put(ATTR_TOKEN, token);
                socket.getAttributes().put(ATTR_PARTICIPANT_ID, participantId);
                int connections = gateway.registerParticipant(sessionId, participantId, socket);
                log.info("realtime connect role=PARTICIPANT session={} participant={} sockets={}",
                        sessionId, participantId, connections);
            }
        }
        // No network sends inside the presence lock. Teacher events invalidate
        // the participant list, which is reloaded from the authoritative DB.
        gateway.broadcastTeachers(sessionId, "PARTICIPANT_CONNECTED", view);
        gateway.send(socket, "RUNTIME_SNAPSHOT", sessionId,
                runtimeSnapshotService.participant(sessionId, participantId));
        gateway.send(socket, "AUTH_OK", sessionId, view);
    }

    private void rejectAuthentication(
            WebSocketSession socket,
            UUID sessionId,
            RuntimeException error
    ) {
        if (error instanceof org.springframework.web.server.ResponseStatusException response
                && response.getStatusCode().value() == 409) {
            // The credential may still be valid. Reconnect with the same token;
            // AUTH_FAILED/1008 would trigger device recovery or token rotation.
            try {
                if (socket.isOpen()) socket.close(new CloseStatus(1013, "Acesso em atualização. Tente novamente."));
            } catch (Exception ignored) {
                // Transport may have closed.
            }
            return;
        }
        String message = error instanceof IllegalArgumentException && error.getMessage() != null
                ? error.getMessage()
                : "Não foi possível autenticar este canal.";
        log.info("realtime auth rejected session={} reason={}", sessionId, error.getClass().getSimpleName());
        if (socket.getAttributes().get(ATTR_TOKEN) == null) gateway.send(socket, "AUTH_FAILED", sessionId, Map.of("message", message));
        try {
            if (socket.isOpen()) {
                socket.close(CloseStatus.POLICY_VIOLATION.withReason(message));
            }
        } catch (Exception ignored) {
            // O transporte já pode ter sido fechado pelo cliente.
        }
    }

    private void submitWordCloud(
            WebSocketSession socket,
            UUID sessionId,
            Object rawWords
    ) {
        UUID participantId = (UUID) socket.getAttributes().get(ATTR_PARTICIPANT_ID);
        if (participantId == null) {
            throw new IllegalArgumentException(
                    "Somente participantes identificados podem enviar palavras."
            );
        }
        if (!(rawWords instanceof List<?> values)) {
            throw new IllegalArgumentException("Envie a resposta no formato de lista.");
        }

        if (values.size() > WordCloudService.MAX_WORDS_PER_PARTICIPANT
                || values.stream().anyMatch(value -> !(value instanceof String))) {
            throw new IllegalArgumentException("Envie até " + WordCloudService.MAX_WORDS_PER_PARTICIPANT
                    + " respostas de texto por lote.");
        }
        List<String> words = values.stream().map(String.class::cast).toList();

        WordCloudService.ParticipantStateView participantState =
                wordCloudService.submitAuthenticated(sessionId, (String) socket.getAttributes().get(ATTR_TOKEN), words);

        gateway.send(
                socket,
                "WORD_CLOUD_PARTICIPANT_STATE",
                sessionId,
                participantState
        );
    }

    private void submitPollVote(
            WebSocketSession socket,
            UUID sessionId,
            Object rawOptionId
    ) {
        UUID participantId = (UUID) socket.getAttributes().get(ATTR_PARTICIPANT_ID);
        if (participantId == null) {
            throw new IllegalArgumentException("Somente participantes identificados podem votar.");
        }
        UUID optionId;
        try {
            optionId = UUID.fromString(String.valueOf(rawOptionId));
        } catch (IllegalArgumentException error) {
            throw new IllegalArgumentException("Opção de enquete inválida.");
        }
        PollService.ParticipantStateView participantState = pollService.voteAuthenticated(
                sessionId,
                (String) socket.getAttributes().get(ATTR_TOKEN),
                optionId
        );
        gateway.send(socket, "POLL_PARTICIPANT_STATE", sessionId, participantState);
    }

    private void sendTeacherState(WebSocketSession socket, UUID sessionId) {
        gateway.send(socket, "LIVE_STAGE_STATE", sessionId, liveStageService.state(sessionId));
        gateway.send(socket, "BUZZER_STATE", sessionId, buzzerService.state(sessionId));
        gateway.send(socket, "TIMER_STATE", sessionId, timerService.state(sessionId));
        gateway.send(socket, "WORD_CLOUD_STATE", sessionId, wordCloudService.state(sessionId));
        gateway.send(socket, "POLL_STATE", sessionId, pollService.state(sessionId));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession socket, CloseStatus status) {
        SessionJoinService.ParticipantConnectionView disconnected = null;
        UUID sessionId;
        synchronized (socket) {
            gateway.release(socket);
            sessionId = (UUID) socket.getAttributes().get(ATTR_SESSION_ID);
            if (sessionId == null) return;
            UUID participantId = (UUID) socket.getAttributes().remove(ATTR_PARTICIPANT_ID);
            String token = (String) socket.getAttributes().remove(ATTR_TOKEN);
            log.info("realtime disconnect session={} participant={} projector={} code={}",
                    sessionId, participantId, Boolean.TRUE.equals(socket.getAttributes().get(ATTR_PROJECTOR)),
                    status.getCode());
            if (Boolean.TRUE.equals(socket.getAttributes().get(ATTR_PROJECTOR))) {
                gateway.unregisterProjector(sessionId, socket);
                return;
            }
            gateway.unregister(sessionId, socket);
            if (participantId == null && isTeacher(socket.getPrincipal())) {
                gateway.unregisterTeacher(sessionId, socket);
            }
            if (participantId != null && token != null) {
                synchronized (presenceLock(sessionId, participantId)) {
                    gateway.unregisterParticipant(sessionId, participantId, socket);
                    if (!gateway.hasOpenSocketForCredential(sessionId, participantId, token)) {
                        try {
                            disconnected = joinService.markDisconnected(sessionId, token);
                        } catch (RuntimeException ignored) {
                            // Token may already have been rotated or released.
                        }
                    }
                }
            }
        }
        if (disconnected != null) gateway.broadcastTeachers(sessionId, "PARTICIPANT_DISCONNECTED", disconnected);
    }

    private static boolean teacherSessionCurrent(WebSocketSession socket) {
        Object authorization = socket.getAttributes().get(SessionRealtimeGateway.ATTR_TEACHER_AUTHORIZATION);
        try {
            return authorization instanceof java.util.function.BooleanSupplier verifier && verifier.getAsBoolean();
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    static boolean isTeacher(Principal principal) {
        return principal instanceof Authentication authentication
                && authentication.isAuthenticated()
                && authentication.getAuthorities().stream()
                        .anyMatch(authority -> "ROLE_TEACHER".equals(authority.getAuthority()));
    }

    @Override
    public void handleTransportError(WebSocketSession socket, Throwable exception) throws Exception {
        log.warn("realtime transport error session={} error={}",
                socket.getAttributes().get(ATTR_SESSION_ID), exception.getClass().getSimpleName());
        if (socket.isOpen()) socket.close(CloseStatus.SERVER_ERROR);
    }

    private static void enforceRateLimit(WebSocketSession socket) {
        long now = System.currentTimeMillis();
        Long window = (Long) socket.getAttributes().get(ATTR_RATE_WINDOW);
        Integer count = (Integer) socket.getAttributes().get(ATTR_RATE_COUNT);
        if (window == null || now - window >= 1000) {
            socket.getAttributes().put(ATTR_RATE_WINDOW, now);
            socket.getAttributes().put(ATTR_RATE_COUNT, 1);
            return;
        }
        int next = (count == null ? 0 : count) + 1;
        socket.getAttributes().put(ATTR_RATE_COUNT, next);
        if (next > MAX_MESSAGES_PER_SECOND) throw new IllegalArgumentException("Muitas mensagens em sequência. Aguarde um instante.");
    }

    private static boolean isProjectorSocket(URI uri) {
        return uri != null && uri.getPath().contains("/ws/projector/");
    }

    private static UUID resolveSessionId(URI uri) {
        if (uri == null) throw new IllegalArgumentException("Sessão WebSocket inválida.");
        String path = uri.getPath();
        String prefix = isProjectorSocket(uri) ? "/ws/projector/" : "/ws/sessions/";
        int index = path.indexOf(prefix);
        if (index < 0) throw new IllegalArgumentException("Sessão WebSocket inválida.");
        String rawId = path.substring(index + prefix.length()).split("/")[0];
        return UUID.fromString(rawId);
    }
}
