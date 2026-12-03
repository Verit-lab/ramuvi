package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Hotfix do /join (I0, 01/12/2026), com as flags equivalentes às de produção: as nove
 * habilitadas abaixo; as demais ficam no padrão desligado (inclusive vínculo automático por
 * e-mail, recuperação de link, convites, hub da turma e estudo por claim de aula ao vivo).
 *
 * <p>Cenário reproduzido: com o código projetado, alguém digita o nome completo de uma aluna sem
 * conta e marca "Lembrar neste dispositivo". Antes da correção, o token de 180 dias continuava
 * entrando como ela depois que a aluna real vinculava a conta. Agora o vínculo revoga os
 * dispositivos lembrados dela e só a conta entra.
 *
 * <p>Fora do escopo (limitação declarada do modelo, ADR-0076 D5): a entrada pelo nome de quem
 * ainda não tem conta continua possível para quem tem o código.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.classroom-join-links-enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.live-member-join.enabled=true",
        "app.study.legacy-device-claims-study-enabled=true",
        "app.learning-core.quiz-shadow-enabled=true",
        "app.learning-core.poll-shadow-enabled=true",
        "app.learning-core.word-cloud-shadow-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.security.join-rate-limit.max-failures=200",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class DeviceClaimRevocationOnLinkHttpIT extends OidcHttpSupport {
    private static final String LIVE = "/api/student-account/live-sessions";

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, DeviceClaimRevocationOnLinkHttpIT.class);
    }

    @LocalServerPort private int port;
    @Autowired private ClassroomService classrooms;
    @Autowired private StudentService students;
    @Autowired private SessionService sessions;
    @Autowired private SessionJoinService joins;
    @Autowired private StudentAccountService accounts;
    @Autowired private JdbcTemplate jdbc;

    @Override int port() { return port; }

    @Test
    void impostorRememberedDeviceStopsWorkingWhenTheRealStudentLinksThroughTheJoinLink() throws Exception {
        String suffix = suffix();
        UUID room = classrooms.create("Turma hotfix " + suffix, null).id();
        String name = "Ana Ribeiro " + suffix;
        var ana = students.create(null, name, null);
        classrooms.enroll(room, ana.id());
        var bystander = students.create(null, "Bruno Teixeira " + suffix, null);
        classrooms.enroll(room, bystander.id());

        // Aula 1: o impostor digita o nome da Ana e pede para lembrar o dispositivo.
        UUID firstClass = sessions.start(room, "Aula 1", Set.of()).id();
        String firstCode = joins.ensureCode(firstClass).code();
        var impostor = anonymous();
        var typed = postJson(impostor, "/api/join/" + firstCode,
                "{\"identity\":\"" + name + "\",\"rememberDevice\":true}");
        assertThat(typed.statusCode()).as(typed.body()).isEqualTo(200);
        String impostorDevice = field(typed.body(), "deviceToken");
        assertThat(impostorDevice).isNotBlank();
        String bystanderDevice = joins.join(firstCode, "Bruno Teixeira " + suffix, true).deviceToken();
        String legacyBearer=field(typed.body(),"token");
        assertThat(getWithParticipant(impostor,firstCode,legacyBearer).statusCode()).isEqualTo(200);

        // A Ana real entra pelo link da turma; o professor vincula o pedido ao cadastro dela.
        var teacher = teacher();
        var real = student("google", sub(), null, null, name);
        var accepted = accept(real, issueLink(teacher, room, 7, false));
        assertThat(field(accepted.body(), "status")).as(accepted.body()).isEqualTo("PENDING_APPROVAL");
        String requestId = field(get(teacher, "/api/classrooms/" + room + "/join-requests").body(), "requestId");
        var approved = post(teacher, "/api/classrooms/" + room + "/join-requests/" + requestId + "/approve",
                "{\"mode\":\"LINK_EXISTING\",\"studentId\":\"" + ana.id() + "\"}");
        assertThat(approved.statusCode()).as(approved.body()).isEqualTo(200);
        assertThat(openClaims(ana.id())).as("o vínculo revoga os dispositivos lembrados da Ana").isZero();
        assertThat(openClaims(bystander.id())).as("os de outros alunos ficam intactos").isEqualTo(1);

        // The legacy bearer from the still-active session is denied without relying on session end.
        assertThat(getWithParticipant(impostor,firstCode,legacyBearer).statusCode()).isBetween(400,499);
        var memberInSameSession=post(real,LIVE+"/"+firstClass+"/join","{}");
        assertThat(memberInSameSession.statusCode()).isEqualTo(200);
        String memberBearer=field(memberInSameSession.body(),"token");
        assertThat(getWithParticipant(impostor,firstCode,memberBearer).statusCode()).isEqualTo(200);
        assertThat(getWithParticipant(impostor,firstCode,legacyBearer).statusCode()).isBetween(400,499);
        sessions.finish(firstClass);

        // Aula 2: o dispositivo lembrado do impostor não entra, não revela o nome nem descobre aulas.
        UUID secondClass = sessions.start(room, "Aula 2", Set.of()).id();
        String code = joins.ensureCode(secondClass).code();
        var unknown = postJson(impostor, "/api/join/" + code + "/device", device("dispositivo-desconhecido"));
        var remembered = postJson(impostor, "/api/join/" + code + "/device", device(impostorDevice));
        assertThat(remembered.statusCode()).isEqualTo(unknown.statusCode()).isBetween(400, 499);
        assertThat(field(remembered.body(), "message")).isEqualTo(field(unknown.body(), "message"));
        assertThat(remembered.body()).doesNotContain("Ana");
        var recognized = postJson(impostor, "/api/join/" + code + "/device/recognize", device(impostorDevice));
        assertThat(recognized.statusCode()).isBetween(400, 499);
        assertThat(recognized.body()).doesNotContain("Ana");
        assertThat(getWithStudyToken(impostor, "/api/learn/live", impostorDevice).statusCode()).isEqualTo(401);
        var byName = postJson(impostor, "/api/join/" + code, "{\"identity\":\"" + name + "\",\"rememberDevice\":true}");
        assertThat(byName.statusCode()).isBetween(400, 499);
        assertThat(participantToken(secondClass, ana.id())).as("nenhum token emitido para a Ana").isNull();

        // A Ana entra pela conta, sem código. O colega sem conta segue com o dispositivo lembrado.
        var member = post(real, LIVE + "/" + secondClass + "/join", "{}");
        assertThat(member.statusCode()).as(member.body()).isEqualTo(200);
        assertThat(field(member.body(), "studentId")).isEqualTo(ana.id().toString());
        var bystanderAgain = postJson(anonymous(), "/api/join/" + code + "/device", device(bystanderDevice));
        assertThat(bystanderAgain.statusCode()).as(bystanderAgain.body()).isEqualTo(200);

        // A revogação é definitiva: desativar a conta depois não ressuscita o token do impostor.
        jdbc.update("update student_accounts set status = 'DISABLED', disabled_at = now() where student_id = ?", ana.id());
        assertThat(postJson(impostor, "/api/join/" + code + "/device", device(impostorDevice)).statusCode())
                .isBetween(400, 499);
    }

    @Test
    void enrollmentInviteClaimAlsoRevokesRememberedDevicesInEveryClassroomOfTheStudent() {
        String suffix = suffix();
        var student = students.create("CV-" + suffix, "Caio Convite " + suffix, null);
        UUID roomA = classrooms.create("Turma A " + suffix, null).id();
        UUID roomB = classrooms.create("Turma B " + suffix, null).id();
        UUID enrollmentA = classrooms.enroll(roomA, student.id()).enrollmentId();
        classrooms.enroll(roomB, student.id());
        for (UUID room : new UUID[] {roomA, roomB}) {
            UUID session = sessions.start(room, "Aula", Set.of()).id();
            assertThat(joins.join(joins.ensureCode(session).code(), "CV-" + suffix, true).deviceToken()).isNotBlank();
            sessions.finish(session);
        }
        assertThat(openClaims(student.id())).isEqualTo(2);

        var identity = new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.OIDC, GOOGLE, UUID.randomUUID().toString());
        accounts.provisionVerifiedIdentity(identity);
        String invite = accounts.issueEnrollmentInvite(enrollmentA).token();
        accounts.claimEnrollmentInviteForVerifiedOidc(invite, identity.issuer(), identity.subject());

        assertThat(openClaims(student.id())).isZero();
        assertThat(jdbc.queryForObject("""
                select count(*) from enrollment_device_claims c join enrollments e on e.id = c.enrollment_id
                 where e.student_id = ? and c.revoked_at is not null""", Integer.class, student.id()))
                .as("revogados, não apagados (trilha de auditoria)").isEqualTo(2);
    }

    // ------------------------------------------------------------- helpers

    private int openClaims(UUID studentId) {
        return jdbc.queryForObject("""
                select count(*) from enrollment_device_claims c join enrollments e on e.id = c.enrollment_id
                 where e.student_id = ? and c.revoked_at is null""", Integer.class, studentId);
    }

    private String participantToken(UUID session, UUID student) {
        return jdbc.queryForObject("""
                select access_token_hash from session_participants where session_id = ? and student_id = ?""",
                String.class, session, student);
    }

    private HttpClient anonymous() {
        return client();
    }

    private HttpResponse<String> postJson(HttpClient client, String path, String body) throws Exception {
        return send(client, "POST", path, body, null);
    }

    private HttpResponse<String> getWithParticipant(HttpClient client,String code,String token) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://localhost:"+port+"/api/join/"+code+"/activities"))
                .header("X-Participant-Token",token).GET().build(),HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> getWithStudyToken(HttpClient client, String path, String token) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("X-Study-Token", token).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private static String device(String token) {
        return "{\"deviceToken\":\"" + token + "\"}";
    }

    private static String sub() {
        return "sub-" + UUID.randomUUID();
    }

    private static String suffix() {
        return UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    }
}
