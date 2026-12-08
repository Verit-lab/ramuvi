package br.com.arenadev.realtime;

import br.com.arenadev.poll.PollService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.stage.LiveStageService;
import br.com.arenadev.timer.SessionTimerService;
import br.com.arenadev.wordcloud.WordCloudService;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.socket.WebSocketSession;

import java.net.URI;
import java.security.Principal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * v0.12.7 (I5): the teacher realtime channel carries the answer key before reveal and civil
 * names. Only a ROLE_TEACHER session may join it; a verified student account (ROLE_STUDENT,
 * OIDC) is a principal too and must be treated as an unauthenticated participant socket.
 */
class TeacherSocketAuthorizationTest {

    private final SessionRealtimeGateway gateway = mock(SessionRealtimeGateway.class);
    private final SessionRuntimeSnapshotService snapshots = mock(SessionRuntimeSnapshotService.class);
    private final SessionSocketHandler handler = new SessionSocketHandler(
            gateway,
            mock(SessionJoinService.class),
            mock(BuzzerService.class),
            mock(SessionTimerService.class),
            mock(WordCloudService.class),
            mock(PollService.class),
            mock(LiveStageService.class),
            snapshots,
            tools.jackson.databind.json.JsonMapper.builder().build()
    );

    @Test
    void studentAccountPrincipalIsNeverRegisteredAsTeacher() throws Exception {
        UUID sessionId = UUID.randomUUID();
        WebSocketSession socket = socket(sessionId, new UsernamePasswordAuthenticationToken(
                "aluna", null, List.of(new SimpleGrantedAuthority("ROLE_STUDENT"))));

        handler.afterConnectionEstablished(socket);

        verify(gateway, never()).registerTeacher(any(), any());
        verify(gateway).send(eq(socket), eq("AUTH_REQUIRED"), eq(sessionId), any());
    }

    @Test
    void teacherSessionStillJoinsTheTeacherChannel() throws Exception {
        UUID sessionId = UUID.randomUUID();
        WebSocketSession socket = socket(sessionId, new UsernamePasswordAuthenticationToken(
                "professor", null, List.of(new SimpleGrantedAuthority("ROLE_TEACHER"))));

        socket.getAttributes().put(SessionRealtimeGateway.ATTR_TEACHER_AUTHORIZATION,
                (java.util.function.BooleanSupplier) () -> true);
        handler.afterConnectionEstablished(socket);

        verify(gateway).registerTeacher(sessionId, socket);
    }

    @Test
    void roleCheckRejectsAnonymousUnauthenticatedAndForeignPrincipals() {
        assertThat(SessionSocketHandler.isTeacher(null)).isFalse();
        Principal plain = () -> "someone";
        assertThat(SessionSocketHandler.isTeacher(plain)).isFalse();
        var unauthenticated = new TestingAuthenticationToken("professor", null, "ROLE_TEACHER");
        unauthenticated.setAuthenticated(false);
        assertThat(SessionSocketHandler.isTeacher(unauthenticated)).isFalse();
        assertThat(SessionSocketHandler.isTeacher(
                new TestingAuthenticationToken("professor", null, "ROLE_TEACHER"))).isTrue();
    }

    private static WebSocketSession socket(UUID sessionId, Principal principal) {
        WebSocketSession socket = mock(WebSocketSession.class);
        Map<String, Object> attributes = new HashMap<>();
        when(socket.getUri()).thenReturn(URI.create("ws://localhost/ws/sessions/" + sessionId));
        when(socket.getAttributes()).thenReturn(attributes);
        when(socket.getPrincipal()).thenReturn(principal);
        return socket;
    }
}
