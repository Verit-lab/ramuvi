package br.com.arenadev.realtime;

import br.com.arenadev.poll.PollService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.stage.LiveStageService;
import br.com.arenadev.timer.SessionTimerService;
import br.com.arenadev.wordcloud.WordCloudService;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ParticipantConnectionLifecycleTest {
    private final UUID session = UUID.randomUUID(), participant = UUID.randomUUID(), student = UUID.randomUUID();
    private final SessionRealtimeGateway gateway = new SessionRealtimeGateway(JsonMapper.builder().build());
    private final SessionJoinService joins = mock(SessionJoinService.class);
    private final AtomicBoolean connected = new AtomicBoolean(false);
    private final SessionSocketHandler handler = new SessionSocketHandler(gateway, joins, mock(BuzzerService.class),
            mock(SessionTimerService.class), mock(WordCloudService.class), mock(PollService.class),
            mock(LiveStageService.class), mock(SessionRuntimeSnapshotService.class), JsonMapper.builder().build());

    ParticipantConnectionLifecycleTest() {
        var entity = mock(SessionParticipant.class);
        when(entity.getId()).thenReturn(participant);
        when(joins.validateParticipantToken(eq(session), anyString())).thenReturn(entity);
        when(joins.credentialCurrent(eq(session), anyString())).thenReturn(true);
        when(joins.markConnected(eq(session), anyString())).thenAnswer(call -> {
            connected.set(true);
            return view(true);
        });
        when(joins.markDisconnected(eq(session), anyString())).thenAnswer(call -> {
            connected.set(false);
            return view(false);
        });
    }

    @Test
    void reconnectCannotOvertakeLastSocketDisconnect() throws Exception {
        var oldSocket = socket();
        authenticate(oldSocket, "current");
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var reconnectValidated = new CountDownLatch(1);
        when(joins.markDisconnected(session, "current")).thenAnswer(call -> {
            entered.countDown();
            if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("test barrier");
            connected.set(false);
            return view(false);
        });
        var nextSocket = socket();
        var entity = mock(SessionParticipant.class);
        when(entity.getId()).thenReturn(participant);
        when(joins.validateParticipantToken(session, "current")).thenAnswer(call -> {
            reconnectValidated.countDown();
            return entity;
        });
        try (var pool = Executors.newFixedThreadPool(2)) {
            var closing = pool.submit(() -> handler.afterConnectionClosed(oldSocket, CloseStatus.NORMAL));
            try {
                assertThat(entered.await(2, TimeUnit.SECONDS)).isTrue();
                var opening = pool.submit(() -> { authenticate(nextSocket, "current"); return null; });
                assertThat(reconnectValidated.await(2, TimeUnit.SECONDS)).isTrue();
                // The reconnect has reached the lifecycle boundary while the DB disconnect is paused.
                assertThat(opening.isDone()).isFalse();
                release.countDown();
                closing.get(5, TimeUnit.SECONDS);
                opening.get(5, TimeUnit.SECONDS);
                assertThat(connected.get()).isTrue();
                assertThat(gateway.diagnostics(session).participantSockets()).isEqualTo(1);
                verify(joins, times(2)).markConnected(session, "current");
            } finally { release.countDown(); }
        }
    }

    @Test
    void sameCredentialKeepsPresenceUntilLastSocketAndDuplicateCloseDoesNotWriteAgain() throws Exception {
        var phone = socket(); var tablet = socket();
        authenticate(phone, "current"); authenticate(tablet, "current");
        handler.afterConnectionClosed(phone, CloseStatus.NORMAL);
        verify(joins, never()).markDisconnected(any(), any());
        assertThat(connected.get()).isTrue();
        handler.afterConnectionClosed(tablet, CloseStatus.NORMAL);
        handler.afterConnectionClosed(tablet, CloseStatus.NORMAL);
        verify(joins, times(1)).markDisconnected(session, "current");
        assertThat(connected.get()).isFalse();
        assertThat(gateway.diagnostics(session).participantSockets()).isZero();
    }

    @Test
    void staleRotatedSocketDoesNotKeepReplacementCredentialOnline() throws Exception {
        var oldSocket = socket(); var replacement = socket();
        authenticate(oldSocket, "old");
        authenticate(replacement, "replacement");
        when(joins.markDisconnected(session, "old")).thenThrow(new IllegalArgumentException("rotated"));
        handler.afterConnectionClosed(replacement, CloseStatus.NORMAL);
        verify(joins).markDisconnected(session, "replacement");
        assertThat(connected.get()).isFalse();
        handler.afterConnectionClosed(oldSocket, CloseStatus.NORMAL);
        assertThat(gateway.diagnostics(session).participantSockets()).isZero();
    }

    @Test
    void failedPresenceWriteDoesNotRegisterOrAuthenticateSocket() throws Exception {
        var socket = socket();
        when(joins.markConnected(session, "current")).thenThrow(new IllegalArgumentException("revoked"));
        authenticate(socket, "current");
        assertThat(gateway.diagnostics(session).participantSockets()).isZero();
        assertThat(socket.getAttributes()).doesNotContainKey(SessionSocketHandler.ATTR_TOKEN);
        verify(socket).close(CloseStatus.POLICY_VIOLATION.withReason("revoked"));
    }

    @Test
    void transientPresenceConflictRequestsReconnectWithoutRejectingCredential() throws Exception {
        var socket = socket();
        when(joins.markConnected(session, "current")).thenThrow(
                new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.CONFLICT, "Acesso em atualização"));
        authenticate(socket, "current");
        assertThat(gateway.diagnostics(session).participantSockets()).isZero();
        assertThat(socket.getAttributes()).doesNotContainKey(SessionSocketHandler.ATTR_TOKEN);
        verify(socket).close(new CloseStatus(1013, "Acesso em atualização. Tente novamente."));
        var frames = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        verify(socket).sendMessage(frames.capture());
        assertThat(frames.getValue().getPayload()).contains("AUTH_REQUIRED").doesNotContain("AUTH_FAILED");
    }

    private SessionJoinService.ParticipantConnectionView view(boolean online) {
        return new SessionJoinService.ParticipantConnectionView(participant, student, "Aluno sintético", online);
    }

    private WebSocketSession socket() {
        var socket = mock(WebSocketSession.class);
        when(socket.getUri()).thenReturn(URI.create("ws://localhost/ws/sessions/" + session));
        when(socket.getAttributes()).thenReturn(new HashMap<>());
        when(socket.isOpen()).thenReturn(true);
        return socket;
    }

    private void authenticate(WebSocketSession socket, String token) throws Exception {
        handler.afterConnectionEstablished(socket);
        handler.handleTextMessage(socket, new TextMessage("{\"type\":\"AUTH_PARTICIPANT\",\"token\":\"" + token + "\"}"));
    }
}
