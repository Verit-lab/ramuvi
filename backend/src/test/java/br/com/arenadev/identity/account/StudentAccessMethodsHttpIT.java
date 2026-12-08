package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class StudentAccessMethodsHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, StudentAccessMethodsHttpIT.class);
    }
    @LocalServerPort private int port;
    @Autowired private StudentAccountService accounts;
    @Autowired private ClassroomService classrooms;
    @Autowired private StudentService students;
    @Autowired private JdbcTemplate jdbc;
    @Override int port() { return port; }

    @Test
    void ownAccessMethodsRequireStudentRoleAndNeverExposeExternalIdentifiers() throws Exception {
        String path = "/api/student-account/access-methods";
        assertThat(get(new Browser(client(), null), path).statusCode()).isEqualTo(401);
        assertThat(get(teacher(), path).statusCode()).isEqualTo(403);
        String original = "ms-" + UUID.randomUUID(), additional = "google-" + UUID.randomUUID();
        var browser = student("microsoft", original, null, false, "Synthetic Student");
        var identity = new StudentAccountService.VerifiedIdentity(StudentAccountService.Method.OIDC, MICROSOFT, original);
        UUID owner = accounts.findActiveVerifiedOidcAccount(MICROSOFT, original).orElseThrow().accountId();
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var student = students.create("METHOD-" + suffix, "Synthetic Student", null);
        var classroom = classrooms.create("Synthetic Methods " + suffix, "M" + suffix);
        var enrollment = classrooms.enroll(classroom.id(), student.id());
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(enrollment.enrollmentId()).token(), owner);
        accounts.linkVerifiedOidcIdentity(identity, new StudentAccountService.VerifiedIdentity(StudentAccountService.Method.OIDC, GOOGLE, additional));
        var response = get(browser, path);
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control")).hasValueSatisfying(value -> assertThat(value).contains("no-store"));
        assertThat(response.body()).contains(owner.toString(), "microsoft", "google", "\"canLink\":false", "\"canRemove\":false")
                .doesNotContain(original, additional, MICROSOFT, GOOGLE, "issuer", "subject");
        var other = student("google", additional, "synthetic@example.test", true, "Synthetic Student");
        assertThat(get(other, "/api/student-account/session").body()).contains(owner.toString());
        jdbc.update("update student_account_identities set revoked_at=now() where issuer=? and subject=?", MICROSOFT, original);
        assertThat(get(browser, path).statusCode()).isEqualTo(401);
        assertThat(get(other, path).statusCode()).isEqualTo(200);
        assertThat(get(other, "/api/classrooms").statusCode()).isEqualTo(403);
    }
}
