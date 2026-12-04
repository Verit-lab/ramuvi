package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.dynamic.MechanicsService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import br.com.arenadev.team.SessionTeamService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.session-teams.enabled=true",
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class SessionTeamsHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SessionTeamsHttpIT.class);
    }

    @LocalServerPort int port;
    @Autowired ClassroomService classrooms;
    @Autowired StudentService students;
    @Autowired SessionService sessions;
    @Autowired MechanicsService mechanics;
    @Autowired SessionTeamService teams;
    @Autowired br.com.arenadev.session.SessionJoinService joinService;
    @Override int port() { return port; }

    private UUID session() {
        var room = classrooms.create("Equipes " + UUID.randomUUID(), null);
        var ana = students.create(null, "Ana", null);
        var bia = students.create(null, "Bia", null);
        var caio = students.create(null, "Caio", null);
        var dora = students.create(null, "Dora", null);
        classrooms.enroll(room.id(), ana.id());
        classrooms.enroll(room.id(), bia.id());
        classrooms.enroll(room.id(), caio.id());
        classrooms.enroll(room.id(), dora.id());
        var session = sessions.start(room.id(), "Aula", Set.of(ana.id(), bia.id(), caio.id(), dora.id()));
        mechanics.setGroups(session.id(), List.of(List.of(ana.id(), bia.id()), List.of(caio.id(), dora.id())));
        return session.id();
    }

    @Test
    void teacherOnlyWithCsrfAndTeamMustBelongToRequestedSession() throws Exception {
        UUID first = session(), second = session();
        UUID team = teams.list(first).getFirst().id();
        String base = "/api/sessions/" + first + "/teams";
        String path = base + "/" + team;
        String wrongSession = "/api/sessions/" + second + "/teams/" + team;
        String payload = "{\"name\":\"Cometas\"}";
        var teacher = teacher();
        var anonymous = new Browser(client(), null);
        var student = student("google", "teams-" + UUID.randomUUID(), null, null, "Aluna");
        assertThat(get(anonymous, base).statusCode()).isEqualTo(401);
        assertThat(get(student, "/api/teacher/capabilities").statusCode()).isEqualTo(403);
        assertThat(get(teacher, "/api/teacher/capabilities").body()).contains("\"sessionTeams\":true");
        assertThat(get(student, base).statusCode()).isEqualTo(403);
        assertThat(send(student.client(), "PATCH", path, payload, student.csrf()).statusCode()).isEqualTo(403);
        assertThat(send(teacher.client(), "PATCH", path, payload, null).statusCode()).isEqualTo(403);
        assertThat(send(teacher.client(), "PATCH", wrongSession, payload, teacher.csrf()).statusCode()).isEqualTo(404);
        assertThat(get(teacher, base).statusCode()).isEqualTo(200);
        var result = send(teacher.client(), "PATCH", path, payload, teacher.csrf());
        assertThat(result.statusCode()).as(result.body()).isEqualTo(200);
        assertThat(result.body()).contains("Cometas");
        assertThat(teams.list(second)).extracting(SessionTeamService.TeamView::name).doesNotContain("Cometas");
    }
    @Test
    void realSocketsReceiveOnlyOwnTeamAndPrivateRefreshAfterCommit() throws Exception {
        UUID id = session();
        var code = joinService.ensureCode(id).code();
        var ana = joinService.join(code, "Ana");
        var caio = joinService.join(code, "Caio");
        var first = teams.list(id).getFirst();
        var second = teams.list(id).getLast();
        teams.update(id, first.id(), "Cometas", null, null);
        teams.update(id, second.id(), "Orion", null, null);
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        try (var a = new TeamSocket(id, ana.token()); var b = new TeamSocket(id, caio.token())) {
            var aSnapshot = json.readTree(a.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam");
            var bSnapshot = json.readTree(b.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam");
            assertThat(aSnapshot.path("team").path("name").asText()).isEqualTo("Cometas");
            assertThat(bSnapshot.path("team").path("name").asText()).isEqualTo("Orion");
            assertThat(aSnapshot.toString()).doesNotContain("Orion", "studentIds", "participantId", "teamId");
            a.await("AUTH_OK");
            b.await("AUTH_OK");

            // A forged team/participant identifier cannot change the authorized subject.
            a.send("{\"type\":\"OWN_TEAM_REQUEST\",\"participantId\":\""+caio.participantId()+"\",\"teamId\":\""+second.id()+"\"}");
            assertThat(json.readTree(a.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Cometas");

            teams.update(id, first.id(), "Cometas II", null, null);
            var invalidationA = json.readTree(a.await("SESSION_TEAM_CHANGED"));
            var invalidationB = json.readTree(b.await("SESSION_TEAM_CHANGED"));
            assertThat(invalidationA.path("payload").isEmpty()).isTrue();
            assertThat(invalidationB.path("payload").isEmpty()).isTrue();
            a.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            b.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            assertThat(json.readTree(a.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Cometas II");
            assertThat(json.readTree(b.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Orion");
            // Fresh session snapshot after reconnect is authoritative.
            try (var reconnect = new TeamSocket(id, ana.token())) {
                assertThat(json.readTree(reconnect.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam").path("team").path("name").asText()).isEqualTo("Cometas II");
            }
            joinService.releaseDevice(id, ana.participantId());
            a.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            assertThat(a.closed.get(8, java.util.concurrent.TimeUnit.SECONDS)).isEqualTo(1008);
            b.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            assertThat(json.readTree(b.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Orion");
        }
    }

    private final class TeamSocket implements AutoCloseable, java.net.http.WebSocket.Listener {
        private final java.util.concurrent.BlockingQueue<String> messages = new java.util.concurrent.LinkedBlockingQueue<>();
        private final StringBuilder fragment = new StringBuilder();
        private final java.util.concurrent.CompletableFuture<Integer> closed = new java.util.concurrent.CompletableFuture<>();
        private final java.net.http.WebSocket socket;
        private final tools.jackson.databind.json.JsonMapper json = tools.jackson.databind.json.JsonMapper.builder().build();

        TeamSocket(UUID id, String token) {
            socket = java.net.http.HttpClient.newHttpClient().newWebSocketBuilder()
                    .connectTimeout(java.time.Duration.ofSeconds(5))
                    .buildAsync(java.net.URI.create("ws://127.0.0.1:" + port + "/ws/sessions/" + id), this)
                    .orTimeout(8, java.util.concurrent.TimeUnit.SECONDS).join();
            send("{\"type\":\"AUTH_PARTICIPANT\",\"token\":\""+token+"\"}");
        }
        @Override public void onOpen(java.net.http.WebSocket ws) { ws.request(1); }
        @Override public java.util.concurrent.CompletionStage<?> onText(java.net.http.WebSocket ws, CharSequence data, boolean last) {
            fragment.append(data);
            if (last) { messages.add(fragment.toString()); fragment.setLength(0); }
            ws.request(1);
            return java.util.concurrent.CompletableFuture.completedFuture(null);
        }
        @Override public java.util.concurrent.CompletionStage<?> onClose(java.net.http.WebSocket ws, int statusCode, String reason) {
            closed.complete(statusCode);
            return java.util.concurrent.CompletableFuture.completedFuture(null);
        }
        void send(String message) { socket.sendText(message, true).orTimeout(5, java.util.concurrent.TimeUnit.SECONDS).join(); }
        String await(String type) throws Exception {
            long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(8);
            while (System.nanoTime() < deadline) {
                String next = messages.poll(100, java.util.concurrent.TimeUnit.MILLISECONDS);
                if (next != null && json.readTree(next).path("type").asText().equals(type)) return next;
            }
            throw new AssertionError("WebSocket não recebeu " + type);
        }
        @Override public void close() { socket.abort(); }
    }
}
