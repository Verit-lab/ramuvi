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
}
