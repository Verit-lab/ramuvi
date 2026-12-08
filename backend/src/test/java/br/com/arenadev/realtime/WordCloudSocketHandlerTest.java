package br.com.arenadev.realtime;

import br.com.arenadev.poll.PollService;
import br.com.arenadev.stage.LiveStageService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.timer.SessionTimerService;
import br.com.arenadev.wordcloud.WordCloudService;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.net.URI;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class WordCloudSocketHandlerTest {

    @Test
    void acceptsSubmissionOnlyAfterParticipantAuthentication() throws Exception {
        UUID sessionId = UUID.randomUUID();
        UUID participantId = UUID.randomUUID();
        String token = "participant-token";

        SessionRealtimeGateway gateway = mock(SessionRealtimeGateway.class);
        SessionJoinService joinService = mock(SessionJoinService.class);
        BuzzerService buzzerService = mock(BuzzerService.class);
        SessionTimerService timerService = mock(SessionTimerService.class);
        WordCloudService wordCloudService = mock(WordCloudService.class);
        PollService pollService = mock(PollService.class);
        LiveStageService liveStageService = mock(LiveStageService.class);
        SessionRuntimeSnapshotService runtimeSnapshotService = mock(SessionRuntimeSnapshotService.class);
        SessionParticipant participant = mock(SessionParticipant.class);

        var connection = new SessionJoinService.ParticipantConnectionView(
                participantId,
                UUID.randomUUID(),
                "Aluno",
                true
        );
        var participantState = new WordCloudService.ParticipantStateView(
                UUID.randomUUID(),
                false,
                2,
                0,
                List.of("Java", "API")
        );

        var runtimeSnapshot = mock(SessionRuntimeSnapshotService.ParticipantRuntimeSnapshot.class);

        when(participant.getId()).thenReturn(participantId);
        when(joinService.validateParticipantToken(sessionId, token))
                .thenReturn(participant);
        when(gateway.registerParticipant(eq(sessionId), eq(participantId), any()))
                .thenReturn(1);
        when(joinService.markConnected(sessionId, token)).thenReturn(connection);
        when(runtimeSnapshotService.participant(sessionId, participantId)).thenReturn(runtimeSnapshot);
        when(wordCloudService.submitAuthenticated(
                sessionId,
                token,
                List.of("Java", "API")
        )).thenReturn(participantState);

        SessionSocketHandler handler = new SessionSocketHandler(
                gateway,
                joinService,
                buzzerService,
                timerService,
                wordCloudService,
                pollService,
                liveStageService,
                runtimeSnapshotService,
                tools.jackson.databind.json.JsonMapper.builder().build()
        );

        WebSocketSession socket = mock(WebSocketSession.class);
        when(socket.getUri()).thenReturn(
                URI.create("ws://localhost/ws/sessions/" + sessionId)
        );
        when(socket.getAttributes()).thenReturn(new HashMap<>());
        when(socket.isOpen()).thenReturn(true);

        handler.afterConnectionEstablished(socket);
        handler.handleTextMessage(
                socket,
                new TextMessage(
                        "{\"type\":\"AUTH_PARTICIPANT\",\"token\":\""
                                + token
                                + "\"}"
                )
        );
        handler.handleTextMessage(
                socket,
                new TextMessage(
                        "{\"type\":\"WORD_CLOUD_SUBMIT\","
                                + "\"words\":[\"Java\",\"API\"]}"
                )
        );

        verify(wordCloudService).submitAuthenticated(
                sessionId,
                token,
                List.of("Java", "API")
        );
        verify(gateway).send(
                socket,
                "WORD_CLOUD_PARTICIPANT_STATE",
                sessionId,
                participantState
        );
        // A previously authenticated socket cannot send another command after revocation.
        when(socket.isOpen()).thenReturn(true);
        when(joinService.validateParticipantToken(sessionId, token)).thenThrow(new IllegalArgumentException("revoked"));
        handler.handleTextMessage(socket,new TextMessage("{\"type\":\"WORD_CLOUD_SUBMIT\",\"words\":[\"Java\",\"API\"]}"));
        verify(wordCloudService,org.mockito.Mockito.times(1)).submitAuthenticated(sessionId,token,List.of("Java","API"));
        verify(socket).close(org.springframework.web.socket.CloseStatus.POLICY_VIOLATION.withReason("Credencial de participante inválida."));

    }
}
