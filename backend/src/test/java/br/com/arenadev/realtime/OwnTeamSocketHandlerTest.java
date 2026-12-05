package br.com.arenadev.realtime;

import br.com.arenadev.poll.PollService;
import br.com.arenadev.ranking.SessionRankingService;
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

import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class OwnTeamSocketHandlerTest {
    @Test
    void requestUsesAuthenticatedParticipantNotClientIdsAndRejectsRevokedCredential() throws Exception {
        UUID sessionId = UUID.randomUUID(), participantId = UUID.randomUUID();
        var gateway = mock(SessionRealtimeGateway.class);
        var join = mock(SessionJoinService.class);
        var snapshots = mock(SessionRuntimeSnapshotService.class);
        var handler = new SessionSocketHandler(gateway, join, mock(BuzzerService.class),
                mock(SessionTimerService.class), mock(WordCloudService.class), mock(PollService.class),
                mock(LiveStageService.class), snapshots, JsonMapper.builder().build());
        var socket = mock(WebSocketSession.class);
        when(socket.getUri()).thenReturn(URI.create("ws://localhost/ws/sessions/" + sessionId));
        when(socket.getAttributes()).thenReturn(new HashMap<>());
        when(socket.isOpen()).thenReturn(true);
        var request = new TextMessage("{\"type\":\"OWN_TEAM_REQUEST\",\"participantId\":\""+UUID.randomUUID()+"\",\"teamId\":\""+UUID.randomUUID()+"\"}");
        handler.afterConnectionEstablished(socket);
        handler.handleTextMessage(socket, request);
        verify(snapshots, never()).ownTeam(any(), any());
        verify(gateway).send(eq(socket), eq("ERROR"), eq(sessionId), any());

        var participant = mock(SessionParticipant.class);
        when(participant.getId()).thenReturn(participantId);
        when(join.validateParticipantToken(sessionId, "credential")).thenReturn(participant);
        when(gateway.registerParticipant(eq(sessionId), eq(participantId), any())).thenReturn(1);
        when(join.markConnected(sessionId, "credential")).thenReturn(new SessionJoinService.ParticipantConnectionView(participantId, UUID.randomUUID(), "Aluno", true));
        var own = new SessionRankingService.OwnTeamState(sessionId, new SessionRankingService.OwnTeamView("Orion", "violeta", "estrela", 15));
        when(snapshots.ownTeam(sessionId, participantId)).thenReturn(own);
        handler.handleTextMessage(socket, new TextMessage("{\"type\":\"AUTH_PARTICIPANT\",\"token\":\"credential\"}"));
        handler.handleTextMessage(socket, request);
        verify(snapshots).ownTeam(sessionId, participantId);
        verify(gateway).send(socket, "OWN_TEAM_STATE", sessionId, own);

        when(join.validateParticipantToken(sessionId, "credential")).thenThrow(new IllegalArgumentException("revoked"));
        handler.handleTextMessage(socket, request);
        verify(snapshots, times(1)).ownTeam(any(), any());
        verify(socket).close(CloseStatus.POLICY_VIOLATION.withReason("Credencial de participante inválida."));
    }
    @Test
    void projectorAndTeacherSocketsCannotSwitchToParticipantRole() throws Exception {
        UUID sessionId = UUID.randomUUID();
        var gateway = mock(SessionRealtimeGateway.class);
        var join = mock(SessionJoinService.class);
        var snapshots = mock(SessionRuntimeSnapshotService.class);
        var handler = new SessionSocketHandler(gateway, join, mock(BuzzerService.class),
                mock(SessionTimerService.class), mock(WordCloudService.class), mock(PollService.class),
                mock(LiveStageService.class), snapshots, JsonMapper.builder().build());
        for (boolean projector : new boolean[]{true, false}) {
            var socket = mock(WebSocketSession.class);
            when(socket.getUri()).thenReturn(URI.create("ws://localhost/ws/" + (projector ? "projector/" : "sessions/") + sessionId));
            when(socket.getAttributes()).thenReturn(new HashMap<>());
            when(socket.isOpen()).thenReturn(true);
            if (!projector) {
                when(socket.getPrincipal()).thenReturn(
                        new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                                "professor", null, java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_TEACHER"))));
                // Model a valid HTTP teacher session, as established by the handshake interceptor.
                socket.getAttributes().put(SessionRealtimeGateway.ATTR_TEACHER_AUTHORIZATION,
                        (java.util.function.BooleanSupplier) () -> true);
            }
            handler.afterConnectionEstablished(socket);
            handler.handleTextMessage(socket, new TextMessage("{\"type\":\"AUTH_PARTICIPANT\",\"token\":\"credential\"}"));
            verify(gateway).send(eq(socket), eq("AUTH_FAILED"), eq(sessionId), any());
            verify(gateway, never()).registerParticipant(eq(sessionId), any(), eq(socket));
        }
        verify(join, never()).validateParticipantToken(any(), any());
        verify(snapshots, never()).participant(any(), any());
    }
}
