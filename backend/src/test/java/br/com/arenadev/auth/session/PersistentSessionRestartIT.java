package br.com.arenadev.auth.session;

import br.com.arenadev.ArenaDevApplication;
import br.com.arenadev.support.FakeOidcProvider;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpCookie;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * v0.12.4 PR D (R-04/R-05/R-27). Real application instances (not MockMvc, not a cached test
 * context) are started, stopped and started again against ONE fresh PostgreSQL database migrated
 * by Flyway (V74). Teacher login is the real /api/auth/login; student login is the REAL Spring OIDC
 * flow (state, nonce, PKCE, RS256 ID Token) against a loopback {@link FakeOidcProvider}. Assertions
 * read identities, roles, rows and timeouts, not only HTTP 200.
 */
@ExtendWith(OutputCaptureExtension.class)
class PersistentSessionRestartIT {
    private static final String CLIENT_ID = "pr-d-client";
    private static final String GOOGLE = "https://accounts.google.com";
    private static final FakeOidcProvider PROVIDER = new FakeOidcProvider(CLIENT_ID);
    private static final String TEACHER = "pr-d-teacher";
    private static final String TEACHER_PASSWORD = "pr-d-teacher-password-synthetic";
    private static final String PUBLIC_ORIGIN = "http://localhost:3000";
    private static final int STUDENT_TIMEOUT_MINUTES = 600;
    private static final String DB_URL = SharedPostgres.jdbcUrl(PersistentSessionRestartIT.class);

    private final List<ConfigurableApplicationContext> running = new ArrayList<>();
    private final JdbcTemplate jdbc = new JdbcTemplate(
            new DriverManagerDataSource(DB_URL, SharedPostgres.username(), SharedPostgres.password()));

    @AfterEach
    void stopInstances() {
        running.forEach(ConfigurableApplicationContext::close);
        running.clear();
    }

    @Test
    void teacherAndStudentSessionsSurviveRestartAndAreSharedByTwoInstancesOfTheSameDatabase(CapturedOutput output)
            throws Exception {
        var a = start();
        assertThat(a.context().getEnvironment().getProperty("spring.session.jdbc.initialize-schema"))
                .as("schema belongs to Flyway, never to Spring Session").isEqualTo("never");
        assertThat(a.context().getBeanNamesForType(JdbcIndexedSessionRepository.class)).hasSize(1);
        assertThat(a.context().getBeanNamesForType(
                org.springframework.boot.session.jdbc.autoconfigure.JdbcSessionDataSourceScriptDatabaseInitializer.class))
                .as("no Spring Session schema initializer").isEmpty();

        Browser teacher = teacherLogin(a);
        String teacherSessionId = sessionId(teacher);
        assertThat(row(teacherSessionId)).containsEntry("principal_name", TEACHER)
                .containsEntry("max_inactive_interval", 240 * 60);

        // The student starts the OIDC flow on instance A and the provider returns to instance B:
        // the pending authorization request (state/nonce/PKCE verifier) is read from the database.
        var b = start();
        String subject = "pr-d-sub-" + UUID.randomUUID();
        Browser student = studentLogin(a, b, subject);
        String studentSessionId = sessionId(student);
        assertThat(studentSessionId).isNotEqualTo(teacherSessionId);
        assertThat(row(studentSessionId)).containsEntry("principal_name", subject)
                .containsEntry("max_inactive_interval", STUDENT_TIMEOUT_MINUTES * 60);
        String accountId = field(get(b, student, "/api/student-account/session").body(), "accountId");
        assertThat(accountId).isNotBlank();

        // Each instance reads both sessions, and each cookie yields only its own identity and role.
        for (var instance : List.of(a, b)) {
            assertThat(field(get(instance, teacher, "/api/auth/session").body(), "username")).isEqualTo(TEACHER);
            assertThat(get(instance, teacher, "/api/student-account/session").statusCode()).isEqualTo(403);
            var me = get(instance, student, "/api/student-account/session");
            assertThat(me.statusCode()).isEqualTo(200);
            assertThat(field(me.body(), "accountId")).isEqualTo(accountId);
            assertThat(me.body()).doesNotContain(TEACHER);
            assertThat(get(instance, student, "/api/auth/session").statusCode()).isEqualTo(403);
            assertThat(get(instance, student, "/api/classrooms").statusCode()).isEqualTo(403);
        }

        // Full restart: every instance stops, then a new one starts on the same database.
        stopInstances();
        var c = start();
        assertThat(field(get(c, teacher, "/api/auth/session").body(), "username")).isEqualTo(TEACHER);
        assertThat(get(c, teacher, "/api/classrooms").statusCode()).isEqualTo(200);
        assertThat(field(get(c, student, "/api/student-account/session").body(), "accountId")).isEqualTo(accountId);
        assertThat(sessionId(teacher)).as("no re-issued cookie").isEqualTo(teacherSessionId);

        // CSRF is a cookie double-submit, independent of the session store: still enforced after restart.
        assertThat(send(c, teacher, "POST", "/api/auth/logout", null, false).statusCode()).isEqualTo(403);
        assertThat(field(get(c, teacher, "/api/auth/session").body(), "username")).isEqualTo(TEACHER);
        var preference = send(c, teacher, "PUT", "/api/teacher/preferences", "{\"sessionTimeoutMinutes\":480}", true);
        assertThat(preference.statusCode()).as(preference.body()).isEqualTo(200);
        assertThat(row(teacherSessionId)).containsEntry("max_inactive_interval", 480 * 60);

        // Teacher logout removes only the teacher's row; the student is untouched.
        assertThat(send(c, teacher, "POST", "/api/auth/logout", null, true).statusCode()).isEqualTo(204);
        assertThat(rowCount(teacherSessionId)).isZero();
        assertThat(get(c, teacher, "/api/auth/session").statusCode()).isEqualTo(401);
        assertThat(get(c, student, "/api/student-account/session").statusCode()).isEqualTo(200);
        assertThat(send(c, student, "POST", "/api/student-account/logout", null, true).statusCode()).isEqualTo(204);
        assertThat(rowCount(studentSessionId)).isZero();
        assertThat(get(c, student, "/api/student-account/session").statusCode()).isEqualTo(401);

        assertThat(output.getAll()).as("no session identifier or cookie value is logged")
                .doesNotContain(teacherSessionId, studentSessionId,
                        encoded(teacherSessionId), encoded(studentSessionId), TEACHER_PASSWORD);
    }

    @Test
    void idleSessionsExpireAreRemovedAndReadsDoNotRewriteAttributes() throws Exception {
        var app = start();
        Browser teacher = teacherLogin(app);
        String id = sessionId(teacher);
        String primary = jdbc.queryForObject("select primary_id from spring_session where session_id = ?", String.class, id);
        String attributesVersion = attributesXmin(primary);
        long accessed = ((Number) row(id).get("last_access_time")).longValue();

        Thread.sleep(20);
        for (int i = 0; i < 3; i++) assertThat(get(app, teacher, "/api/auth/session").statusCode()).isEqualTo(200);
        assertThat(attributesXmin(primary)).as("read-only requests do not rewrite session attributes")
                .isEqualTo(attributesVersion);
        assertThat(((Number) row(id).get("last_access_time")).longValue()).as("sliding inactivity").isGreaterThan(accessed);

        // Inactivity beyond the session's own MAX_INACTIVE_INTERVAL: next request is anonymous.
        ageBeyondTimeout(id);
        assertThat(get(app, teacher, "/api/auth/session").statusCode()).isEqualTo(401);
        assertThat(rowCount(id)).as("expired session is deleted on access").isZero();

        // Scheduled cleanup removes idle sessions nobody touches again, attributes included,
        // and keeps the active ones.
        Browser idle = teacherLogin(app);
        Browser active = teacherLogin(app);
        String idleId = sessionId(idle);
        String idlePrimary = jdbc.queryForObject("select primary_id from spring_session where session_id = ?",
                String.class, idleId);
        ageBeyondTimeout(idleId);
        app.context().getBean(JdbcIndexedSessionRepository.class).cleanUpExpiredSessions();
        assertThat(rowCount(idleId)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from spring_session_attributes where session_primary_id = ?",
                Integer.class, idlePrimary)).isZero();
        assertThat(get(app, active, "/api/auth/session").statusCode()).isEqualTo(200);
    }

    @Test
    void forgedCookiesAreAnonymousAndLoginRotatesAPreExistingSession() throws Exception {
        var app = start();
        Browser victim = teacherLogin(app);

        Browser forged = new Browser(client(), null);
        setSessionCookie(forged, encoded(UUID.randomUUID().toString()));
        assertThat(get(app, forged, "/api/auth/session").statusCode()).isEqualTo(401);
        setSessionCookie(forged, sessionId(victim)); // raw ID, not the Base64 cookie form
        assertThat(get(app, forged, "/api/auth/session").statusCode()).isEqualTo(401);

        // An anonymous session exists before login (pending OIDC authorization request, 30 min).
        Browser browser = new Browser(client(), null);
        assertThat(get(app, browser, "/api/student-oidc/authorization/google").statusCode()).isEqualTo(302);
        String anonymous = sessionId(browser);
        assertThat(row(anonymous)).containsEntry("max_inactive_interval", 30 * 60);
        assertThat(row(anonymous).get("principal_name")).isNull();
        browser = new Browser(browser.client(), csrf(app, browser.client()));
        var login = send(app, browser, "POST", "/api/auth/login",
                "{\"username\":\"" + TEACHER + "\",\"password\":\"" + TEACHER_PASSWORD + "\"}", true);
        assertThat(login.statusCode()).isEqualTo(200);
        assertThat(sessionId(browser)).as("session fixation protection").isNotEqualTo(anonymous);
        assertThat(rowCount(anonymous)).isZero();
        assertThat(row(sessionId(browser))).containsEntry("principal_name", TEACHER);
    }

    @Test
    void sessionCookieIsHttpOnlyLaxAndSecureWhenConfigured() throws Exception {
        var app = start("--server.servlet.session.cookie.secure=true");
        HttpClient client = client();
        String csrf = csrf(app, client);
        var login = client.send(HttpRequest.newBuilder(URI.create(app.url("/api/auth/login")))
                        .header("Content-Type", "application/json").header("X-XSRF-TOKEN", csrf)
                        .POST(HttpRequest.BodyPublishers.ofString(
                                "{\"username\":\"" + TEACHER + "\",\"password\":\"" + TEACHER_PASSWORD + "\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(login.statusCode()).isEqualTo(200);
        String cookie = login.headers().allValues("Set-Cookie").stream()
                .filter(value -> value.startsWith("SESSION=")).findFirst().orElseThrow();
        assertThat(cookie).contains("; Path=/", "; Secure", "; HttpOnly", "; SameSite=Lax")
                .doesNotContain("Max-Age", "Expires");
        String value = cookie.substring("SESSION=".length(), cookie.indexOf(';'));
        String id = new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
        assertThat(row(id)).containsEntry("principal_name", TEACHER);
        assertThat(login.body()).doesNotContain(id).doesNotContain(value);
    }

    @Test
    void unreadablePersistedAttributeMeansSignInAgainNeverA500(CapturedOutput output) throws Exception {
        var app = start();
        Browser teacher = teacherLogin(app);
        String id = sessionId(teacher);
        // Simulates a session written by an incompatible older build (e.g. Spring Security upgrade).
        jdbc.update("""
                update spring_session_attributes set attribute_bytes = ?
                where attribute_name = 'SPRING_SECURITY_CONTEXT'
                  and session_primary_id = (select primary_id from spring_session where session_id = ?)""",
                new byte[]{(byte) 0xAC, (byte) 0xED, 0, 5, 1, 2, 3}, id);
        assertThat(get(app, teacher, "/api/auth/session").statusCode()).isEqualTo(401);
        assertThat(get(app, teacher, "/api/classrooms").statusCode()).isEqualTo(401);
        assertThat(output.getAll()).contains("Atributo de sessão persistida ilegível").doesNotContain(id, encoded(id));

        Browser again = teacherLogin(app);
        assertThat(field(get(app, again, "/api/auth/session").body(), "username")).isEqualTo(TEACHER);
    }

    @Test
    void documentedEmergencySwitchFallsBackToInMemorySessions() throws Exception {
        long before = jdbc.queryForObject("select count(*) from spring_session", Long.class);
        var app = start("--spring.autoconfigure.exclude="
                + "org.springframework.boot.session.jdbc.autoconfigure.JdbcSessionAutoConfiguration");
        assertThat(app.context().getBeanNamesForType(JdbcIndexedSessionRepository.class)).isEmpty();
        Browser teacher = teacherLogin(app);
        assertThat(field(get(app, teacher, "/api/auth/session").body(), "username")).isEqualTo(TEACHER);
        assertThat(cookies(teacher).stream().map(HttpCookie::getName)).contains("JSESSIONID").doesNotContain("SESSION");
        assertThat(jdbc.queryForObject("select count(*) from spring_session", Long.class)).isEqualTo(before);
    }

    // ----- instances -----

    record Instance(ConfigurableApplicationContext context, int port) {
        String url(String path) { return "http://localhost:" + port + path; }
    }

    record Browser(HttpClient client, String csrf) { }

    /** Test-only provider endpoints; issuers stay the production values. Not component-scanned. */
    static class FakeProviderRegistrations {
        @Bean
        @Primary
        ClientRegistrationRepository prDFakeProviderRegistrations() {
            return new InMemoryClientRegistrationRepository(ClientRegistration.withRegistrationId("google")
                    .clientId(CLIENT_ID)
                    .clientSecret("pr-d-secret")
                    .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
                    .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                    .redirectUri("{baseUrl}/api/student-oidc/callback/{registrationId}")
                    .scope("openid", "profile", "email")
                    .authorizationUri(PROVIDER.baseUrl() + "/authorize")
                    .tokenUri(PROVIDER.baseUrl() + "/token")
                    .jwkSetUri(PROVIDER.baseUrl() + "/jwks")
                    .issuerUri(GOOGLE)
                    .userNameAttributeName("sub")
                    .clientName("Google")
                    .build());
        }
    }

    private Instance start(String... extra) {
        List<String> args = new ArrayList<>(List.of(
                "--server.port=0",
                "--spring.main.banner-mode=off",
                "--spring.datasource.url=" + DB_URL,
                "--spring.datasource.username=" + SharedPostgres.username(),
                "--spring.datasource.password=" + SharedPostgres.password(),
                "--spring.datasource.hikari.maximum-pool-size=4",
                "--app.teacher.username=" + TEACHER,
                "--app.teacher.password=" + TEACHER_PASSWORD,
                "--app.teacher.session-timeout-minutes=240",
                "--app.student-identity.oidc.enabled=true",
                "--app.student-identity.oidc.google-client-id=unused",
                "--app.student-identity.oidc.google-client-secret=unused",
                "--app.student-identity.oidc.public-base-url=" + PUBLIC_ORIGIN,
                "--app.student-identity.session-timeout-minutes=" + STUDENT_TIMEOUT_MINUTES,
                "--app.security.login-rate-limit.max-failures=100"));
        args.addAll(List.of(extra));
        ConfigurableApplicationContext context = new SpringApplicationBuilder(
                ArenaDevApplication.class, FakeProviderRegistrations.class)
                .run(args.toArray(String[]::new));
        running.add(context);
        return new Instance(context, Integer.parseInt(context.getEnvironment().getProperty("local.server.port")));
    }

    // ----- browser flows -----

    private Browser teacherLogin(Instance app) throws Exception {
        HttpClient client = client();
        Browser browser = new Browser(client, csrf(app, client));
        var login = send(app, browser, "POST", "/api/auth/login",
                "{\"username\":\"" + TEACHER + "\",\"password\":\"" + TEACHER_PASSWORD + "\"}", true);
        assertThat(login.statusCode()).isEqualTo(200);
        return browser;
    }

    private Browser studentLogin(Instance authorizeOn, Instance callbackOn, String subject) throws Exception {
        HttpClient client = client();
        Browser anonymous = new Browser(client, null);
        var authorize = get(authorizeOn, anonymous, "/api/student-oidc/authorization/google");
        assertThat(authorize.statusCode()).isEqualTo(302);
        Map<String, String> query = query(URI.create(authorize.headers().firstValue("Location").orElseThrow()));
        String pending = sessionId(anonymous);
        String code = PROVIDER.prepareCode(GOOGLE, subject, query.get("nonce"), null, null, "Aluno Sintético");
        var callback = get(callbackOn, anonymous, "/api/student-oidc/callback/google?code=" + code
                + "&state=" + URLEncoder.encode(query.get("state"), StandardCharsets.UTF_8));
        assertThat(callback.statusCode()).as("OIDC callback on the other instance").isEqualTo(302);
        // R-27: absolute public origin, not the backend host/port that served the callback.
        assertThat(callback.headers().firstValue("Location")).hasValue(PUBLIC_ORIGIN + "/learn?connected=1");
        assertThat(sessionId(anonymous)).as("session ID rotated at login").isNotEqualTo(pending);
        assertThat(rowCount(pending)).isZero();
        return new Browser(client, csrf(callbackOn, client));
    }

    private String csrf(Instance app, HttpClient client) throws Exception {
        var response = get(app, new Browser(client, null), "/api/auth/csrf");
        assertThat(response.statusCode()).isEqualTo(200);
        return field(response.body(), "token");
    }

    private HttpResponse<String> get(Instance app, Browser browser, String path) throws Exception {
        return send(app, browser, "GET", path, null, false);
    }

    private HttpResponse<String> send(Instance app, Browser browser, String method, String path, String body,
                                      boolean withCsrf) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(app.url(path))).header("Content-Type", "application/json");
        if (withCsrf) request.header("X-XSRF-TOKEN", browser.csrf());
        return browser.client().send(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }

    private static HttpClient client() {
        CookieManager cookies = new CookieManager();
        cookies.setCookiePolicy(CookiePolicy.ACCEPT_ALL);
        return HttpClient.newBuilder().cookieHandler(cookies).followRedirects(HttpClient.Redirect.NEVER).build();
    }

    private static List<HttpCookie> cookies(Browser browser) {
        return ((CookieManager) browser.client().cookieHandler().orElseThrow()).getCookieStore().getCookies();
    }

    /** Session ID as stored in SPRING_SESSION.SESSION_ID (the cookie carries it Base64-encoded). */
    private static String sessionId(Browser browser) {
        String value = cookies(browser).stream().filter(cookie -> cookie.getName().equals("SESSION"))
                .map(HttpCookie::getValue).findFirst().orElseThrow();
        return new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
    }

    private static void setSessionCookie(Browser browser, String value) {
        var store = ((CookieManager) browser.client().cookieHandler().orElseThrow()).getCookieStore();
        store.removeAll();
        HttpCookie cookie = new HttpCookie("SESSION", value);
        cookie.setPath("/");
        cookie.setVersion(0);
        store.add(URI.create("http://localhost/"), cookie);
    }

    private static String encoded(String id) {
        return Base64.getEncoder().encodeToString(id.getBytes(StandardCharsets.UTF_8));
    }

    // ----- database -----

    private Map<String, Object> row(String sessionId) {
        return jdbc.queryForMap("select principal_name, max_inactive_interval, last_access_time, expiry_time"
                + " from spring_session where session_id = ?", sessionId);
    }

    private int rowCount(String sessionId) {
        return jdbc.queryForObject("select count(*) from spring_session where session_id = ?", Integer.class, sessionId);
    }

    private String attributesXmin(String primaryId) {
        return jdbc.queryForObject("select string_agg(attribute_name || ':' || xmin::text, ',' order by attribute_name)"
                + " from spring_session_attributes where session_primary_id = ?", String.class, primaryId);
    }

    private void ageBeyondTimeout(String sessionId) {
        jdbc.update("""
                update spring_session
                set last_access_time = last_access_time - (max_inactive_interval + 60) * 1000::bigint,
                    expiry_time = last_access_time - 60000
                where session_id = ?""", sessionId);
    }

    // ----- parsing -----

    private static String field(String json, String name) {
        var match = java.util.regex.Pattern.compile("\"" + java.util.regex.Pattern.quote(name) + "\":\"?([^\",}]*)\"?")
                .matcher(json);
        return match.find() ? match.group(1) : null;
    }

    private static Map<String, String> query(URI uri) {
        Map<String, String> values = new LinkedHashMap<>();
        for (String pair : uri.getRawQuery().split("&")) {
            String[] parts = pair.split("=", 2);
            values.put(URLDecoder.decode(parts[0], StandardCharsets.UTF_8),
                    parts.length == 2 ? URLDecoder.decode(parts[1], StandardCharsets.UTF_8) : "");
        }
        return values;
    }
}
