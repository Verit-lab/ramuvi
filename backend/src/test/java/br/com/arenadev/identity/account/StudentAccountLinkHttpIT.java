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

import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * I01 dual-proof link flow against the real Spring OIDC pipeline and a signed synthetic IdP
 * ({@link br.com.arenadev.support.FakeOidcProvider}). Only provider endpoints are fake.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.account-link.enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class StudentAccountLinkHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, StudentAccountLinkHttpIT.class);
    }

    @LocalServerPort private int port;
    @Autowired private StudentAccountService accounts;
    @Autowired private ClassroomService classrooms;
    @Autowired private StudentService students;
    @Autowired private JdbcTemplate jdbc;
    @Override int port() { return port; }

    private static final String LINK = "/api/student-account/link";

    record Ctx(Browser browser, String sub, UUID owner) { }
    record Auth(String registration, String state, String nonce, String challenge, String callbackPath, String url) { }

    /** Enrolled Microsoft student with an account (the "original" identity). */
    Ctx enrolled() throws Exception {
        String sub = "ms-" + UUID.randomUUID();
        var browser = student("microsoft", sub, null, false, "Synthetic Student");
        UUID owner = accounts.findActiveVerifiedOidcAccount(MICROSOFT, sub).orElseThrow().accountId();
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var student = students.create("LINK-" + suffix, "Synthetic Student", null);
        var classroom = classrooms.create("Synthetic Link " + suffix, "L" + suffix);
        var enrollment = classrooms.enroll(classroom.id(), student.id());
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(enrollment.enrollmentId()).token(), owner);
        return new Ctx(browser, sub, owner);
    }

    Auth start(Ctx ctx, String provider) throws Exception { return start(ctx, provider, "LINK"); }

    Auth start(Ctx ctx, String provider, String operation) throws Exception {
        var response = post(ctx.browser(), LINK + "/start", "{\"accountId\":\"" + ctx.owner() + "\",\"provider\":\"" + provider + "\",\"operation\":\"" + operation + "\"}");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control")).hasValueSatisfying(v -> assertThat(v).contains("no-store"));
        return parse(field(response.body(), "authorizationUrl"));
    }

    static Auth parse(String url) {
        Map<String, String> query = new LinkedHashMap<>();
        for (String pair : URI.create(url).getRawQuery().split("&")) {
            String[] parts = pair.split("=", 2);
            query.put(URLDecoder.decode(parts[0], StandardCharsets.UTF_8),
                    parts.length == 2 ? URLDecoder.decode(parts[1], StandardCharsets.UTF_8) : "");
        }
        URI redirect = URI.create(query.get("redirect_uri"));
        assertThat(redirect.getRawPath()).startsWith(LINK + "/callback/");
        assertThat(query).containsKeys("state", "nonce", "code_challenge").containsEntry("max_age", "0")
                .containsEntry("prompt", "login").containsEntry("code_challenge_method", "S256");
        return new Auth(redirect.getRawPath().substring((LINK + "/callback/").length()), query.get("state"),
                query.get("nonce"), query.get("code_challenge"), redirect.getRawPath(), url);
    }

    /** Provider returns the user to the link callback with a freshly signed ID token. */
    HttpResponse<String> callback(Ctx ctx, Auth auth, String subject, Long authTime) throws Exception {
        return callback(ctx, auth, subject, authTime, auth.challenge(), auth.state());
    }

    HttpResponse<String> callback(Ctx ctx, Auth auth, String subject, Long authTime, String challenge, String state)
            throws Exception {
        String issuer = auth.registration().equals("google") ? GOOGLE : MICROSOFT;
        String code = PROVIDER.prepareCode(issuer, subject, auth.nonce(), null, null, "Synthetic Person",
                authTime, challenge);
        return send(ctx.browser().client(), "GET", auth.callbackPath() + "?code=" + code + "&state="
                + java.net.URLEncoder.encode(state, StandardCharsets.UTF_8), null, null);
    }

    static long now() { return Instant.now().getEpochSecond(); }

    String location(HttpResponse<String> response) {
        assertThat(response.statusCode()).isEqualTo(302);
        return response.headers().firstValue("Location").orElseThrow();
    }

    /** Completes REAUTH and returns the TARGET authorization request. */
    Auth reauth(Ctx ctx, String provider) throws Exception {
        Auth first = start(ctx, provider);
        assertThat(first.registration()).isEqualTo("microsoft");
        String next = location(callback(ctx, first, ctx.sub(), now()));
        assertThat(next).startsWith(PROVIDER.baseUrl() + "/authorize");
        Auth target = parse(next);
        assertThat(target.registration()).isEqualTo(provider);
        return target;
    }

    Auth reachConfirm(Ctx ctx, String targetSub) throws Exception {
        Auth target = reauth(ctx, "google");
        assertThat(location(callback(ctx, target, targetSub, now()))).endsWith("/learn/conta?link=confirm");
        return target;
    }

    String intentBody(Ctx ctx) throws Exception {
        return "{\"intentId\":\"" + field(get(ctx.browser(), LINK + "/status").body(), "intentId") + "\"}";
    }

    int identities() { return jdbc.queryForObject("select count(*) from student_account_identities", Integer.class); }
    int accountsCount() { return jdbc.queryForObject("select count(*) from student_accounts", Integer.class); }
    int linkedTo(String sub) {
        return jdbc.queryForObject("select count(*) from student_account_identities where subject=?", Integer.class, sub);
    }

    void assertFailedAndClean(Ctx ctx, int identitiesBefore, int accountsBefore) throws Exception {
        assertThat(get(ctx.browser(), LINK + "/status").statusCode()).isEqualTo(404);
        assertThat(identities()).isEqualTo(identitiesBefore);
        assertThat(accountsCount()).isEqualTo(accountsBefore);
    }

    @Test
    void fullDualProofFlowLinksSecondIdentityToSameAccountWithoutOrphanOrSessionChange() throws Exception {
        Ctx ctx = enrolled();
        String targetSub = "google-" + UUID.randomUUID();
        int accountsBefore = accountsCount();
        reachConfirm(ctx, targetSub);
        assertThat(get(ctx.browser(), LINK + "/status").body()).contains("\"phase\":\"CONFIRM\"", "\"targetProvider\":\"google\"")
                .doesNotContain(targetSub, GOOGLE);
        assertThat(linkedTo(targetSub)).isZero(); // nothing persisted before explicit confirmation
        var confirmed = post(ctx.browser(), LINK + "/confirm", intentBody(ctx));
        assertThat(confirmed.statusCode()).isEqualTo(204);
        assertThat(accountsCount()).isEqualTo(accountsBefore);
        assertThat(linkedTo(targetSub)).isEqualTo(1);
        // The session still belongs to the ORIGINAL identity (SecurityContext untouched).
        assertThat(get(ctx.browser(), "/api/student-account/session").body()).contains("\"provider\":\"microsoft\"");
        assertThat(get(ctx.browser(), "/api/student-account/access-methods").body())
                .contains("\"canLink\":true", "google", "microsoft").doesNotContain(targetSub, ctx.sub());
        var second = student("google", targetSub, null, false, "Synthetic Student");
        assertThat(get(second, "/api/student-account/session").body()).contains(ctx.owner().toString());
        assertThat(accountsCount()).isEqualTo(accountsBefore);
    }

    @Test
    void removeRequiresBothProofsAndRevokesOnlyOtherIdentity() throws Exception {
        Ctx ctx = enrolled();
        String targetSub = "google-" + UUID.randomUUID();
        assertThat(get(ctx.browser(), "/api/student-account/access-methods").body()).contains("\"canRemove\":false");
        reachConfirm(ctx, targetSub);
        assertThat(post(ctx.browser(), LINK + "/confirm", intentBody(ctx)).statusCode()).isEqualTo(204);
        var second = student("google", targetSub, null, false, "Synthetic Student");
        int ids = identities(), accs = accountsCount();
        assertThat(get(ctx.browser(), "/api/student-account/access-methods").body()).contains("\"canRemove\":true");
        Auth first = start(ctx, "google", "REMOVE");
        Auth target = parse(location(callback(ctx, first, ctx.sub(), now())));
        assertThat(location(callback(ctx, target, targetSub, now()))).endsWith("link=confirm");
        var status = get(ctx.browser(), LINK + "/status");
        assertThat(status.body()).contains("\"operation\":\"REMOVE\"", "\"phase\":\"CONFIRM\"");
        assertThat(get(second, "/api/student-account/session").statusCode()).isEqualTo(200);
        assertThat(post(ctx.browser(), LINK + "/confirm", intentBody(ctx)).statusCode()).isEqualTo(204);
        assertThat(get(second, "/api/student-account/session").statusCode()).isEqualTo(401);
        assertThat(get(ctx.browser(), "/api/student-account/session").body()).contains(ctx.owner().toString());
        assertThat(get(ctx.browser(), "/api/student-account/access-methods").body()).contains("\"canRemove\":false");
        assertThat(identities()).isEqualTo(ids);
        assertThat(accountsCount()).isEqualTo(accs);
        assertThat(jdbc.queryForObject("select revoked_at is not null from student_account_identities where subject=?", Boolean.class, targetSub)).isTrue();
    }

    @Test
    void removeRejectsUnknownOtherAccountAndCurrentIdentity() throws Exception {
        Ctx ctx = enrolled(), other = enrolled();
        int ids = identities(), accs = accountsCount();
        for (String subject : new String[]{ctx.sub(), other.sub(), "unknown-" + UUID.randomUUID()}) {
            Auth first = start(ctx, "microsoft", "REMOVE");
            Auth target = parse(location(callback(ctx, first, ctx.sub(), now())));
            assertThat(location(callback(ctx, target, subject, now()))).endsWith("link=error");
            assertFailedAndClean(ctx, ids, accs);
        }
    }

    @Test
    void freshAuthTimeIsRequiredOnBothProofsAndIatIsNeverAFallback() throws Exception {
        Ctx ctx = enrolled();
        int ids = identities(), accs = accountsCount();
        for (Long bad : new Long[]{null, now() - 3600, now() + 3600}) {
            Auth first = start(ctx, "google");
            assertThat(location(callback(ctx, first, ctx.sub(), bad))).endsWith("/learn/conta?link=error");
            assertFailedAndClean(ctx, ids, accs);
        }
        for (Long bad : new Long[]{null, now() - 3600, now() + 3600}) {
            Auth target = reauth(ctx, "google");
            String sub = "google-" + UUID.randomUUID();
            assertThat(location(callback(ctx, target, sub, bad))).endsWith("/learn/conta?link=error");
            assertFailedAndClean(ctx, ids, accs);
            assertThat(linkedTo(sub)).isZero();
        }
    }

    @Test
    void wrongOriginTargetEqualToOriginAndExistingOrRevokedTargetsAreRefused() throws Exception {
        Ctx ctx = enrolled();
        int ids = identities(), accs = accountsCount();
        Auth first = start(ctx, "google");
        assertThat(location(callback(ctx, first, "ms-other-" + UUID.randomUUID(), now()))).endsWith("link=error");
        assertFailedAndClean(ctx, ids, accs);

        Auth sameTarget = reauth(ctx, "microsoft");
        assertThat(location(callback(ctx, sameTarget, ctx.sub(), now()))).endsWith("link=error");
        assertFailedAndClean(ctx, ids, accs);

        Ctx other = enrolled(); // an independent account already owns this identity
        Auth existing = reauth(ctx, "microsoft");
        assertThat(location(callback(ctx, existing, other.sub(), now()))).endsWith("link=error");
        assertFailedAndClean(ctx, ids + 1, accs + 1);

        String revoked = "google-" + UUID.randomUUID();
        accounts.linkVerifiedOidcIdentity(new StudentAccountService.VerifiedIdentity(StudentAccountService.Method.OIDC, MICROSOFT, other.sub()),
                new StudentAccountService.VerifiedIdentity(StudentAccountService.Method.OIDC, GOOGLE, revoked));
        jdbc.update("update student_account_identities set revoked_at=now() where subject=?", revoked);
        Auth revokedTarget = reauth(ctx, "google");
        assertThat(location(callback(ctx, revokedTarget, revoked, now()))).endsWith("link=error");
        assertThat(get(ctx.browser(), LINK + "/status").statusCode()).isEqualTo(404);
    }

    @Test
    void invalidStateDoesNotConsumeButReplayCancelAndWrongPkceDoNotLink() throws Exception {
        Ctx ctx = enrolled();
        int ids = identities(), accs = accountsCount();
        Auth first = start(ctx, "google");
        assertThat(location(callback(ctx, first, ctx.sub(), now(), first.challenge(), "forged-state"))).endsWith("link=error");
        assertThat(get(ctx.browser(), LINK + "/status").body()).contains("\"phase\":\"REAUTH\""); // not consumed
        String next = location(callback(ctx, first, ctx.sub(), now()));
        assertThat(next).startsWith(PROVIDER.baseUrl());
        assertThat(location(callback(ctx, first, ctx.sub(), now()))).endsWith("link=error"); // replay
        // Replay does not consume the valid next phase; cancel explicitly before another attempt.
        assertThat(get(ctx.browser(), LINK + "/status").body()).contains("\"phase\":\"TARGET\"");
        assertThat(post(ctx.browser(), LINK + "/cancel", intentBody(ctx)).statusCode()).isEqualTo(204);
        assertFailedAndClean(ctx, ids, accs);

        Auth pkce = start(ctx, "google"); // verifier will not match this challenge
        assertThat(location(callback(ctx, pkce, ctx.sub(), now(), challengeOf("another-verifier"), pkce.state()))).endsWith("link=error");
        assertFailedAndClean(ctx, ids, accs);

        Auth cancelled = start(ctx, "google");
        assertThat(post(ctx.browser(), LINK + "/cancel", intentBody(ctx)).statusCode()).isEqualTo(204);
        assertThat(location(callback(ctx, cancelled, ctx.sub(), now()))).endsWith("link=error");
        assertFailedAndClean(ctx, ids, accs);

        Auth denied = start(ctx, "google");
        var refusal = send(ctx.browser().client(), "GET", denied.callbackPath() + "?error=access_denied&state="
                + denied.state(), null, null);
        assertThat(location(refusal)).endsWith("link=cancelled");
        assertFailedAndClean(ctx, ids, accs);
    }

    @Test
    void confirmIsSingleUseAndConcurrentConfirmationsLinkExactlyOnce() throws Exception {
        Ctx ctx = enrolled();
        String targetSub = "google-" + UUID.randomUUID();
        reachConfirm(ctx, targetSub);
        String body = intentBody(ctx);
        var pool = Executors.newFixedThreadPool(4);
        try {
            Callable<Integer> confirm = () -> post(ctx.browser(), LINK + "/confirm", body).statusCode();
            var results = pool.invokeAll(java.util.List.of(confirm, confirm, confirm, confirm));
            int ok = 0;
            for (var result : results) if (result.get() == 204) ok++;
            assertThat(ok).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
        assertThat(linkedTo(targetSub)).isEqualTo(1);
        assertThat(post(ctx.browser(), LINK + "/confirm", body).statusCode()).isEqualTo(409);
    }

    @Test
    void staleConfirmationCannotConfirmOrCancelReplacementIntent() throws Exception {
        Ctx ctx = enrolled();
        String first = "google-" + UUID.randomUUID(), second = "google-" + UUID.randomUUID();
        reachConfirm(ctx, first);
        String stale = intentBody(ctx);
        reachConfirm(ctx, second);
        String current = intentBody(ctx);
        assertThat(current).isNotEqualTo(stale);
        assertThat(post(ctx.browser(), LINK + "/confirm", stale).statusCode()).isEqualTo(409);
        assertThat(post(ctx.browser(), LINK + "/cancel", stale).statusCode()).isEqualTo(409);
        assertThat(post(ctx.browser(), LINK + "/confirm", current).statusCode()).isEqualTo(204);
        assertThat(linkedTo(first)).isZero();
        assertThat(linkedTo(second)).isEqualTo(1);
    }

    @Test
    void intentIsBoundToSessionAccountAndOriginalIdentity() throws Exception {
        Ctx ctx = enrolled();
        String targetSub = "google-" + UUID.randomUUID();
        reachConfirm(ctx, targetSub);
        String body = intentBody(ctx);
        // Another session of the same identity cannot see or confirm the intent.
        var fresh = student("microsoft", ctx.sub(), null, false, "Synthetic Student");
        assertThat(get(fresh, LINK + "/status").statusCode()).isEqualTo(404);
        assertThat(post(fresh, LINK + "/confirm", body).statusCode()).isEqualTo(409);
        // The account becomes unavailable between proof and confirmation.
        jdbc.update("update student_accounts set status='DISABLED', disabled_at=now() where id=?", ctx.owner());
        assertThat(post(ctx.browser(), LINK + "/confirm", body).statusCode()).isEqualTo(409);
        assertThat(linkedTo(targetSub)).isZero();
    }

    @Test
    void rejectsWrongSignedNonceAndIssuerAndLogoutInvalidatesPendingProof() throws Exception {
        Ctx ctx = enrolled();
        int ids = identities(), accs = accountsCount();
        for (boolean wrongIssuer : new boolean[]{false, true}) {
            Auth first = start(ctx, "google");
            String code = PROVIDER.prepareCode(wrongIssuer ? GOOGLE : MICROSOFT, ctx.sub(),
                    wrongIssuer ? first.nonce() : "different-nonce", null, false, "Synthetic", now(), first.challenge());
            var response = send(ctx.browser().client(), "GET", first.callbackPath() + "?code=" + code + "&state="
                    + java.net.URLEncoder.encode(first.state(), StandardCharsets.UTF_8), null, null);
            assertThat(location(response)).endsWith("link=error");
            assertFailedAndClean(ctx, ids, accs);
        }
        Auth target = reauth(ctx, "google");
        assertThat(post(ctx.browser(), "/api/student-account/logout", "{}").statusCode()).isEqualTo(204);
        assertThat(callback(ctx, target, "google-" + UUID.randomUUID(), now()).statusCode()).isEqualTo(401);
        assertThat(identities()).isEqualTo(ids);
        assertThat(accountsCount()).isEqualTo(accs);
    }

    @Test
    void csrfRoleProviderAndAnonymousChecks() throws Exception {
        Ctx ctx = enrolled();
        var noCsrf = send(ctx.browser().client(), "POST", LINK + "/start", "{\"provider\":\"google\"}", null);
        assertThat(noCsrf.statusCode()).isEqualTo(403);
        assertThat(send(ctx.browser().client(), "POST", LINK + "/confirm", "{}", null).statusCode()).isEqualTo(403);
        assertThat(send(ctx.browser().client(), "POST", LINK + "/cancel", "{}", null).statusCode()).isEqualTo(403);
        assertThat(post(ctx.browser(), LINK + "/start", "{\"provider\":\"evil\"}").statusCode()).isEqualTo(409);
        assertThat(post(ctx.browser(), LINK + "/start", "{}").statusCode()).isEqualTo(409);
        var teacher = teacher();
        assertThat(post(teacher, LINK + "/start", "{\"provider\":\"google\"}").statusCode()).isEqualTo(403);
        assertThat(get(teacher, LINK + "/status").statusCode()).isEqualTo(403);
        var anonymous = new Browser(client(), null);
        assertThat(get(anonymous, LINK + "/status").statusCode()).isEqualTo(401);
        assertThat(send(anonymous.client(), "GET", LINK + "/callback/google?code=x&state=y", null, null).statusCode())
                .isEqualTo(401);
    }

    @Test
    void accountWithoutActiveStudentCannotStartAndLoginCallbackStaysSeparate() throws Exception {
        String sub = "ms-" + UUID.randomUUID();
        var browser = student("microsoft", sub, null, false, "No Enrollment");
        var response = post(browser, LINK + "/start", "{\"provider\":\"google\"}");
        assertThat(response.statusCode()).isEqualTo(409);
        assertThat(get(browser, "/api/student-account/access-methods").body()).contains("\"canLink\":false");
    }

    @Test
    void refusesInvalidAudienceExpiryAndSignatureInBothProofs() throws Exception {
        Ctx ctx = enrolled();
        int ids = identities(), accs = accountsCount();
        for (var fault : br.com.arenadev.support.FakeOidcProvider.InvalidProof.values()) {
            for (boolean target : new boolean[]{false, true}) {
                Auth auth = target ? reauth(ctx, "google") : start(ctx, "google");
                String issuer = target ? GOOGLE : MICROSOFT;
                String subject = target ? "invalid-" + UUID.randomUUID() : ctx.sub();
                String code = PROVIDER.prepareInvalidProof(issuer, subject, auth.nonce(), now(), auth.challenge(), fault);
                assertThat(location(sendCode(ctx, auth, code))).endsWith("link=error");
                assertFailedAndClean(ctx, ids, accs);
            }
        }
    }

    private HttpResponse<String> sendCode(Ctx ctx, Auth auth, String code) throws Exception {
        return send(ctx.browser().client(), "GET", auth.callbackPath() + "?code=" + code + "&state="
                + java.net.URLEncoder.encode(auth.state(), StandardCharsets.UTF_8), null, null);
    }

    @Test
    void concurrentCallbackCannotAdvanceTwiceAndLogoutDuringExchangeDiscardsProof() throws Exception {
        Ctx ctx = enrolled();
        int ids = identities(), accs = accountsCount();
        var pool = Executors.newSingleThreadExecutor();
        try {
            Auth first = start(ctx, "google");
            String code = PROVIDER.prepareCode(MICROSOFT, ctx.sub(), first.nonce(), null, false, "Synthetic", now(), first.challenge());
            var pause = PROVIDER.pauseToken(code);
            var pending = pool.submit(() -> sendCode(ctx, first, code));
            try {
                assertThat(pause.entered().await(3, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
                assertThat(location(sendCode(ctx, first, code))).endsWith("link=error");
            } finally { pause.release().countDown(); }
            Auth target = parse(location(pending.get(6, java.util.concurrent.TimeUnit.SECONDS)));
            String sub = "google-" + UUID.randomUUID();
            String targetCode = PROVIDER.prepareCode(GOOGLE, sub, target.nonce(), null, false, "Synthetic", now(), target.challenge());
            var pausedTarget = PROVIDER.pauseToken(targetCode);
            var targetPending = pool.submit(() -> sendCode(ctx, target, targetCode));
            try {
                assertThat(pausedTarget.entered().await(3, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
                assertThat(post(ctx.browser(), "/api/student-account/logout", "{}").statusCode()).isEqualTo(204);
            } finally { pausedTarget.release().countDown(); }
            assertThat(location(targetPending.get(6, java.util.concurrent.TimeUnit.SECONDS))).endsWith("link=error");
            assertThat(identities()).isEqualTo(ids);
            assertThat(accountsCount()).isEqualTo(accs);
            assertThat(linkedTo(sub)).isZero();
        } finally { pool.shutdownNow(); }
    }

    private static String challengeOf(String verifier) throws Exception {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
    }
}
