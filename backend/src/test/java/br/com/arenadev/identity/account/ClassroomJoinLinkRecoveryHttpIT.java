package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * v0.12.4 PR C (R-08) over HTTP on PostgreSQL 17 + Flyway (V75), recovery ON with a
 * two-key ring (k1 retired-for-encryption, k2 active).
 *
 * <p>Authorization model note: this installation has a single teacher principal
 * (ROLE_TEACHER, InMemoryUserDetailsManager); classrooms have no per-teacher owner. "Teacher
 * of another classroom" therefore does not exist as a principal; the boundary covered here is
 * anonymous (401), student (403), teacher without CSRF (403) and unknown classroom (404).
 * When multi-teacher ownership exists, reveal must reuse that ownership check.</p>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.student-identity.classroom-join-links-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.student-identity.join-link-recovery.enabled=true",
        "app.student-identity.join-link-recovery.active-key-id=k2",
        "app.security.join-rate-limit.max-failures=200",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class ClassroomJoinLinkRecoveryHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, ClassroomJoinLinkRecoveryHttpIT.class);
        registry.add("app.student-identity.join-link-recovery.keys",
                () -> "k1:" + JoinLinkSecretCipherTest.KEY_A + ",k2:" + JoinLinkSecretCipherTest.KEY_B);
    }

    @LocalServerPort private int port;
    @Autowired private ClassroomService classrooms;
    @Autowired private JdbcTemplate jdbc;

    @Override int port() { return port; }

    @Test
    void onlyAnAuthenticatedTeacherWithCsrfCanRevealAndEveryResponseIsNoStore() throws Exception {
        UUID room = room();
        var teacher = teacher();
        String token = issueLink(teacher, room, 7, false);
        String reveal = revealPath(room);

        var anonymous = new Browser(client(), null);
        assertThat(send(anonymous.client(), "POST", reveal, null, csrf(anonymous.client())).statusCode())
                .isEqualTo(401);
        var student = student("google", "sub-" + UUID.randomUUID(), mail(), true, "Aluna Curiosa");
        var studentTry = post(student, reveal, null);
        assertThat(studentTry.statusCode()).isEqualTo(403);
        assertThat(studentTry.body()).doesNotContain(token);
        var noCsrf = send(teacher.client(), "POST", reveal, null, null);
        assertThat(noCsrf.statusCode()).isEqualTo(403);
        assertThat(noCsrf.body()).doesNotContain(token);
        // GET is not a reveal route: the secret is never produced by a navigable URL.
        assertThat(get(teacher, reveal).statusCode()).isIn(404, 405);
        assertThat(post(teacher, revealPath(UUID.randomUUID()), null).statusCode()).isEqualTo(404);

        var revealed = post(teacher, reveal, null);
        assertThat(revealed.statusCode()).isEqualTo(200);
        assertSecretHeaders(revealed);
        assertThat(field(revealed.body(), "token")).isEqualTo(token);
        assertThat(field(revealed.body(), "path")).isEqualTo("/learn?account=1#ingresso=" + token);
        assertThat(revealed.headers().map().toString()).doesNotContain(token);

        // Common APIs expose only a boolean, never the secret, ciphertext or kid.
        var status = get(teacher, "/api/classrooms/" + room + "/join-link");
        assertThat(status.body()).contains("\"recoverable\":true").doesNotContain(token)
                .doesNotContain("ciphertext").doesNotContain("token_key_id").doesNotContain("k2");
        assertThat(get(teacher, "/api/classrooms/" + room + "/join-requests").body()).doesNotContain(token);

        // At rest: AES-GCM payload with the active kid, never the plaintext.
        var row = jdbc.queryForMap("select token_ciphertext, token_key_id from classroom_join_links"
                + " where classroom_id = ? and revoked_at is null", room);
        assertThat(row.get("token_key_id")).isEqualTo("k2");
        byte[] sealed = (byte[]) row.get("token_ciphertext");
        assertThat(sealed).hasSize(JoinLinkSecretCipher.IV_BYTES + 32 + 16);
        assertThat(new String(sealed, StandardCharsets.ISO_8859_1)).doesNotContain(token);

        // The revealed link is the real one: a student joins with it.
        var joined = accept(student, token);
        assertThat(joined.statusCode()).as(joined.body()).isEqualTo(200);
    }

    @Test
    void refusalsAreNoStoreToo() throws Exception {
        var teacher = teacher();
        var none = post(teacher, revealPath(room()), null);
        assertThat(none.statusCode()).isEqualTo(404);
        assertThat(field(none.body(), "code")).isEqualTo("NO_ACTIVE_LINK");
        assertSecretHeaders(none);
    }

    @Test
    void legacyHashOnlyLinksStayValidButAreNeverRecovered() throws Exception {
        UUID room = room();
        String legacy = "LEGACYAAAAAAAAAAAAAAAAAAAAAAAAA2";
        assertThat(legacy).matches("[A-Z2-7]{32}");
        jdbc.update("""
                insert into classroom_join_links (id, classroom_id, token_hash, expires_at)
                values (?, ?, ?, now() + interval '7 days')
                """, UUID.randomUUID(), room, ClassroomJoinLinkService.digest(legacy));
        var teacher = teacher();

        assertThat(get(teacher, "/api/classrooms/" + room + "/join-link").body())
                .contains("\"active\":true").contains("\"recoverable\":false");
        var refused = post(teacher, revealPath(room), null);
        assertThat(refused.statusCode()).isEqualTo(409);
        assertThat(field(refused.body(), "code")).isEqualTo("NOT_RECOVERABLE");
        assertThat(refused.body()).contains("Gere um novo link").doesNotContain(legacy);
        assertSecretHeaders(refused);

        var student = student("google", "sub-" + UUID.randomUUID(), mail(), true, "Aluno Legado");
        assertThat(accept(student, legacy).statusCode()).as("legacy contract preserved").isEqualTo(200);
    }

    @Test
    void revocationRotationArchiveAndExpiryShredTheCiphertext() throws Exception {
        var teacher = teacher();
        UUID room = room();
        String first = issueLink(teacher, room, 7, false);
        String second = issueLink(teacher, room, 7, true);
        assertThat(second).isNotEqualTo(first);
        assertThat(field(post(teacher, revealPath(room), null).body(), "token")).isEqualTo(second);
        assertThat(jdbc.queryForObject("""
                select count(*) from classroom_join_links
                 where classroom_id = ? and revoked_at is not null and token_ciphertext is null
                   and token_key_id is null
                """, Integer.class, room)).as("rotation shreds the previous link").isEqualTo(1);

        assertThat(send(teacher.client(), "DELETE", "/api/classrooms/" + room + "/join-link", null,
                teacher.csrf()).statusCode()).isEqualTo(204);
        assertThat(post(teacher, revealPath(room), null).statusCode()).isEqualTo(404);
        assertThat(jdbc.queryForObject("select count(*) from classroom_join_links where classroom_id = ?"
                + " and token_ciphertext is not null", Integer.class, room)).isZero();

        // Expiry: refused (410) and shredded on the first reveal attempt.
        UUID expiring = room();
        issueLink(teacher, expiring, 1, false);
        jdbc.update("update classroom_join_links set created_at = now() - interval '3 days',"
                + " expires_at = now() - interval '1 second' where classroom_id = ?", expiring);
        assertThat(get(teacher, "/api/classrooms/" + expiring + "/join-link").body())
                .contains("\"recoverable\":false");
        var expired = post(teacher, revealPath(expiring), null);
        assertThat(expired.statusCode()).isEqualTo(410);
        assertThat(field(expired.body(), "code")).isEqualTo("EXPIRED");
        assertThat(jdbc.queryForObject("select count(*) from classroom_join_links where classroom_id = ?"
                + " and token_ciphertext is not null", Integer.class, expiring)).isZero();

        // Archiving the classroom revokes and shreds as well.
        var archived = classrooms.create("Arquivo " + UUID.randomUUID().toString().substring(0, 6), null);
        issueLink(teacher, archived.id(), 7, false);
        classrooms.update(archived.id(), archived.name(), null, false);
        assertThat(jdbc.queryForObject("select count(*) from classroom_join_links where classroom_id = ?"
                + " and token_ciphertext is not null", Integer.class, archived.id())).isZero();
        assertThat(post(teacher, revealPath(archived.id()), null).statusCode()).isEqualTo(409);

        // The database itself refuses a revoked row that still keeps a ciphertext.
        assertThat(jdbc.queryForObject("""
                select count(*) from pg_constraint where conname = 'ck_classroom_join_link_revoked_shredded'
                """, Integer.class)).isEqualTo(1);
    }

    @Test
    void retiredKidTamperingAndCiphertextCopiedFromAnotherClassroomFailClosed() throws Exception {
        var teacher = teacher();

        // Key rotated out of the ring: the link still works by hash but is not recoverable.
        UUID retired = room();
        UUID retiredLink = UUID.randomUUID();
        String retiredToken = "RETIREDAAAAAAAAAAAAAAAAAAAAAAAA2";
        var gone = new JoinLinkSecretCipher(true, "gone:" + JoinLinkSecretCipherTest.key(9), "gone")
                .seal(retiredToken, retiredLink, retired);
        jdbc.update("""
                insert into classroom_join_links (id, classroom_id, token_hash, expires_at, token_ciphertext, token_key_id)
                values (?, ?, ?, now() + interval '7 days', ?, ?)
                """, retiredLink, retired, ClassroomJoinLinkService.digest(retiredToken), gone.payload(), gone.kid());
        assertThat(get(teacher, "/api/classrooms/" + retired + "/join-link").body()).contains("\"recoverable\":false");
        assertThat(post(teacher, revealPath(retired), null).statusCode()).isEqualTo(409);

        // An older kid still in the ring keeps decrypting after rotation (k1 -> k2).
        UUID older = room();
        UUID olderLink = UUID.randomUUID();
        String olderToken = "OLDERKIDAAAAAAAAAAAAAAAAAAAAAAA2";
        var k1 = new JoinLinkSecretCipher(true, "k1:" + JoinLinkSecretCipherTest.KEY_A, "k1")
                .seal(olderToken, olderLink, older);
        jdbc.update("""
                insert into classroom_join_links (id, classroom_id, token_hash, expires_at, token_ciphertext, token_key_id)
                values (?, ?, ?, now() + interval '7 days', ?, 'k1')
                """, olderLink, older, ClassroomJoinLinkService.digest(olderToken), k1.payload());
        assertThat(field(post(teacher, revealPath(older), null).body(), "token")).isEqualTo(olderToken);

        // Tampered ciphertext.
        UUID tampered = room();
        issueLink(teacher, tampered, 7, false);
        jdbc.update("update classroom_join_links set token_ciphertext = overlay(token_ciphertext placing"
                + " '\\x00'::bytea from 20 for 1) where classroom_id = ? and revoked_at is null", tampered);
        assertThat(post(teacher, revealPath(tampered), null).statusCode()).isEqualTo(409);

        // Ciphertext + kid copied from classroom A into classroom B's open row (AAD binding).
        UUID roomA = room();
        UUID roomB = room();
        String tokenA = issueLink(teacher, roomA, 7, false);
        issueLink(teacher, roomB, 7, false);
        jdbc.update("""
                update classroom_join_links b
                   set token_ciphertext = a.token_ciphertext, token_key_id = a.token_key_id
                  from classroom_join_links a
                 where a.classroom_id = ? and a.revoked_at is null
                   and b.classroom_id = ? and b.revoked_at is null
                """, roomA, roomB);
        var swapped = post(teacher, revealPath(roomB), null);
        assertThat(swapped.statusCode()).isEqualTo(409);
        assertThat(swapped.body()).doesNotContain(tokenA);
    }

    @Test
    void concurrentIssueAndRevealLeaveOneOpenLinkAndRevealIsIdempotent() throws Exception {
        var teacher = teacher();
        UUID room = room();
        issueLink(teacher, room, 7, false);
        int workers = 8;
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(workers);
        try {
            List<Future<HttpResponse<String>>> results = new ArrayList<>();
            for (int i = 0; i < workers; i++) {
                boolean issue = i % 2 == 0;
                Callable<HttpResponse<String>> call = () -> {
                    start.await();
                    return issue
                            ? post(teacher, "/api/classrooms/" + room + "/join-link", "{\"validDays\":7}")
                            : post(teacher, revealPath(room), null);
                };
                results.add(pool.submit(call));
            }
            start.countDown();
            for (var result : results) {
                assertThat(result.get().statusCode()).as(result.get().body()).isIn(200, 201);
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("select count(*) from classroom_join_links where classroom_id = ?"
                + " and revoked_at is null", Integer.class, room)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from classroom_join_links where classroom_id = ?"
                + " and revoked_at is not null and token_ciphertext is not null", Integer.class, room)).isZero();

        // Repeated reveals return the same open token and change nothing.
        var before = jdbc.queryForMap("select token_ciphertext, accepted_count, revoked_at from classroom_join_links"
                + " where classroom_id = ? and revoked_at is null", room);
        var tokens = new HashSet<String>();
        for (int i = 0; i < 3; i++) tokens.add(field(post(teacher, revealPath(room), null).body(), "token"));
        assertThat(tokens).hasSize(1);
        byte[] openHash = jdbc.queryForObject("select token_hash from classroom_join_links where classroom_id = ?"
                + " and revoked_at is null", byte[].class, room);
        assertThat(ClassroomJoinLinkService.digest(tokens.iterator().next())).isEqualTo(openHash);
        var after = jdbc.queryForMap("select token_ciphertext, accepted_count, revoked_at from classroom_join_links"
                + " where classroom_id = ? and revoked_at is null", room);
        assertThat((byte[]) after.get("token_ciphertext")).isEqualTo((byte[]) before.get("token_ciphertext"));
        assertThat(after.get("accepted_count")).isEqualTo(before.get("accepted_count"));
    }

    // ------------------------------------------------------------- helpers

    private static void assertSecretHeaders(HttpResponse<String> response) {
        assertThat(response.headers().firstValue("Cache-Control")).hasValueSatisfying(
                value -> assertThat(value).contains("no-store"));
        assertThat(response.headers().firstValue("Pragma")).contains("no-cache");
        assertThat(response.headers().firstValue("X-Robots-Tag")).hasValueSatisfying(
                value -> assertThat(value).contains("noindex"));
        assertThat(response.headers().firstValue("Referrer-Policy")).contains("no-referrer");
    }

    private UUID room() {
        return classrooms.create("Turma recuperável " + UUID.randomUUID().toString().substring(0, 8), null).id();
    }

    private static String revealPath(UUID room) {
        return "/api/classrooms/" + room + "/join-link/reveal";
    }

    private static String mail() {
        return "r" + UUID.randomUUID().toString().substring(0, 10) + "@escola.example";
    }
}
