package br.com.arenadev.realtime;

import org.junit.jupiter.api.Test;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SessionRealtimeGatewayResilienceTest {

    private final SessionRealtimeGateway gateway =
            new SessionRealtimeGateway(tools.jackson.databind.json.JsonMapper.builder().build());

    @Test
    void slowSocketIsClosedWithoutStallingTheNextSender() throws Exception {
        UUID sessionId = UUID.randomUUID();
        WebSocketSession slow = socket("slow");
        CountDownLatch blocked = new CountDownLatch(1);
        doAnswer(invocation -> {
            blocked.countDown();
            Thread.sleep(SessionRealtimeGateway.SEND_TIME_LIMIT.toMillis() + 1_500);
            return null;
        }).when(slow).sendMessage(any(TextMessage.class));
        gateway.registerTeacher(sessionId, slow);

        Thread stuck = new Thread(() -> gateway.send(slow, "FIRST", sessionId, "a"));
        stuck.start();
        assertThat(blocked.await(2, TimeUnit.SECONDS)).isTrue();
        Thread.sleep(SessionRealtimeGateway.SEND_TIME_LIMIT.toMillis() + 300);

        long started = System.nanoTime();
        gateway.send(slow, "SECOND", sessionId, "b");
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);

        assertThat(elapsedMs).isLessThan(1_000);
        verify(slow, timeout(1_000)).close(CloseStatus.SESSION_NOT_RELIABLE);
        stuck.join(5_000);
    }

    @Test
    void silentSocketIsClosedAfterTheIdleLimit() throws Exception {
        WebSocketSession silent = socket("silent");
        WebSocketSession live = socket("live");
        gateway.touch(silent);
        gateway.touch(live);

        // Both were seen just now: nothing to close yet.
        assertThat(gateway.closeIdle(Instant.now())).isZero();

        // Past the idle limit without another frame, both count as half-open.
        Instant later = Instant.now().plus(SessionRealtimeGateway.IDLE_LIMIT).plusSeconds(1);
        assertThat(gateway.closeIdle(later)).isEqualTo(2);
        verify(silent).close(CloseStatus.SESSION_NOT_RELIABLE);
        verify(live).close(CloseStatus.SESSION_NOT_RELIABLE);
    }

    @Test
    void diagnosticsCountSocketsByRoleWithoutPersonalData() {
        UUID sessionId = UUID.randomUUID();
        gateway.registerTeacher(sessionId, socket("teacher"));
        gateway.registerProjector(sessionId, socket("projector"));
        UUID participant = UUID.randomUUID();
        gateway.registerParticipant(sessionId, participant, socket("phone"));
        gateway.registerParticipant(sessionId, participant, socket("tablet"));

        var diagnostics = gateway.diagnostics(sessionId);

        assertThat(diagnostics.teacherSockets()).isEqualTo(1);
        assertThat(diagnostics.projectorSockets()).isEqualTo(1);
        assertThat(diagnostics.connectedParticipants()).isEqualTo(1);
        assertThat(diagnostics.participantSockets()).isEqualTo(2);
    }

    @Test
    void releasedSocketIsNotSweptAgain() throws Exception {
        WebSocketSession socket = socket("released");
        gateway.touch(socket);
        gateway.release(socket);

        assertThat(gateway.closeIdle(Instant.now().plus(SessionRealtimeGateway.IDLE_LIMIT).plusSeconds(1))).isZero();
        verify(socket, never()).close(any(CloseStatus.class));
    }

    @Test
    void passiveParticipantCannotReceiveEventsAfterRevocation() throws Exception {
        UUID session=UUID.randomUUID();
        WebSocketSession revoked=socket("revoked"), legitimate=socket("legitimate");
        revoked.getAttributes().put(SessionRealtimeGateway.ATTR_PARTICIPANT_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> false);
        legitimate.getAttributes().put(SessionRealtimeGateway.ATTR_PARTICIPANT_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> true);
        gateway.registerParticipant(session,UUID.randomUUID(),revoked);
        gateway.registerParticipant(session,UUID.randomUUID(),legitimate);
        gateway.broadcastParticipants(session,"PRIVATE_TEST",Map.of("value","student-only"));
        verify(revoked,never()).sendMessage(any(TextMessage.class));
        verify(revoked).close(CloseStatus.POLICY_VIOLATION.withReason("Credencial de participante inválida."));
        verify(legitimate).sendMessage(any(TextMessage.class));
    }

    @Test
    void terminalSignalDoesNotExposeOriginalPayloadAfterSessionEnds() throws Exception {
        UUID session=UUID.randomUUID();
        WebSocketSession participant=socket("finished");
        participant.getAttributes().put(SessionRealtimeGateway.ATTR_PARTICIPANT_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> false);
        gateway.registerParticipant(session,UUID.randomUUID(),participant);
        gateway.broadcast(session,"SESSION_FINISHED",Map.of("internal","do-not-send"));
        var message=org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        verify(participant).sendMessage(message.capture());
        assertThat(message.getValue().getPayload()).contains("SESSION_FINISHED",session.toString()).doesNotContain("do-not-send");
    }

    @Test
    void revokedProjectorReceivesNoRegularFrameAndTerminalSignalIsMinimal() throws Exception {
        UUID session = UUID.randomUUID();
        WebSocketSession revoked = socket("revoked-projector"), legitimate = socket("legitimate-projector");
        revoked.getAttributes().put(SessionRealtimeGateway.ATTR_PROJECTOR_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> false);
        legitimate.getAttributes().put(SessionRealtimeGateway.ATTR_PROJECTOR_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> true);
        gateway.registerProjector(session, revoked);
        gateway.registerProjector(session, legitimate);
        gateway.broadcastProjectors(session, "PUBLIC_TEST", Map.of("value", "current"));
        verify(revoked, never()).sendMessage(any(TextMessage.class));
        verify(revoked).close(CloseStatus.POLICY_VIOLATION.withReason("Código do projetor inválido."));
        verify(legitimate).sendMessage(any(TextMessage.class));

        // The actual container would remove a closed socket. Exercise the
        // terminal path separately with a still-open but no-longer-valid code.
        WebSocketSession finishing = socket("finishing-projector");
        finishing.getAttributes().put(SessionRealtimeGateway.ATTR_PROJECTOR_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> false);
        gateway.registerProjector(session, finishing);
        gateway.broadcastProjectors(session, "SESSION_FINISHED", Map.of("internal", "do-not-send"));
        var message = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        verify(finishing).sendMessage(message.capture());
        assertThat(message.getValue().getPayload()).contains("SESSION_FINISHED", session.toString())
                .doesNotContain("do-not-send");
    }

    @Test
    void nativeSocketClosedDuringDecorationDoesNotAbortBroadcast() throws Exception {
        UUID sessionId = UUID.randomUUID();
        WebSocketSession closing = mock(WebSocketSession.class,
                org.mockito.Mockito.withSettings().extraInterfaces(org.springframework.web.socket.adapter.NativeWebSocketSession.class));
        WebSocketSession live = socket("remaining");
        var nativeSession = mock(jakarta.websocket.Session.class);
        var nativeSocket = (org.springframework.web.socket.adapter.NativeWebSocketSession) closing;
        when(nativeSocket.getNativeSession()).thenReturn(nativeSession);
        var open = new java.util.concurrent.atomic.AtomicBoolean(true);
        when(closing.isOpen()).thenAnswer(call -> open.get());
        when(closing.getAttributes()).thenReturn(new HashMap<>());
        when(nativeSession.getUserProperties()).thenAnswer(call -> {
            open.set(false);
            throw new IllegalStateException("closed native session");
        });
        gateway.registerTeacher(sessionId, closing);
        gateway.registerTeacher(sessionId, live);
        gateway.broadcastTeachers(sessionId, "TEST", Map.of("value", "synthetic"));
        verify(closing, never()).sendMessage(any(TextMessage.class));
        verify(live).sendMessage(any(TextMessage.class));
    }

    @Test
    void sharedParticipantEventIsEncodedOnceButEverySocketIsAuthorized() throws Exception {
        var mapper = org.mockito.Mockito.spy(tools.jackson.databind.json.JsonMapper.builder().build());
        var local = new SessionRealtimeGateway(mapper);
        UUID id = UUID.randomUUID();
        UUID participant = UUID.randomUUID();
        var first = socket("first");
        var second = socket("second-device");
        var third = socket("third");
        var revoked = socket("revoked");
        var foreign = socket("foreign");
        var checks = new java.util.concurrent.atomic.AtomicInteger();
        for (var allowed : java.util.List.of(first, second, third)) {
            allowed.getAttributes().put(SessionRealtimeGateway.ATTR_PARTICIPANT_AUTHORIZATION,
                    (java.util.function.BooleanSupplier) () -> { checks.incrementAndGet(); return true; });
        }
        revoked.getAttributes().put(SessionRealtimeGateway.ATTR_PARTICIPANT_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> { checks.incrementAndGet(); return false; });
        local.registerParticipant(id, participant, first);
        local.registerParticipant(id, participant, second);
        local.registerParticipant(id, UUID.randomUUID(), third);
        local.registerParticipant(id, UUID.randomUUID(), revoked);
        local.registerParticipant(UUID.randomUUID(), UUID.randomUUID(), foreign);
        local.broadcastParticipants(id, "SHARED_TEST", Map.of("value", "synthetic"));
        verify(mapper, org.mockito.Mockito.times(1)).writeValueAsString(any(SessionRealtimeGateway.RealtimeEvent.class));
        assertThat(checks.get()).isEqualTo(4);
        var a = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        var b = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        var c = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        verify(first).sendMessage(a.capture()); verify(second).sendMessage(b.capture()); verify(third).sendMessage(c.capture());
        assertThat(a.getValue().getPayload()).isEqualTo(b.getValue().getPayload()).isEqualTo(c.getValue().getPayload());
        verify(revoked, never()).sendMessage(any(TextMessage.class));
        verify(foreign, never()).sendMessage(any(TextMessage.class));
    }

    // No id stubbed on purpose: the gateway must not depend on getId().
    private static WebSocketSession socket(String name) {
        WebSocketSession socket = mock(WebSocketSession.class, name);
        when(socket.isOpen()).thenReturn(true);
        when(socket.getAttributes()).thenReturn(new HashMap<>());
        when(socket.getTextMessageSizeLimit()).thenReturn(64 * 1024);
        return socket;
    }
}
