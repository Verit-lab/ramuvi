package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.activity.*;
import br.com.arenadev.journey.*;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.FutureTask;

import static org.assertj.core.api.Assertions.assertThat;

/** Opt-in, isolated async-activity browser contract: real backend, PostgreSQL and OIDC callback.
 * The only substituted service is the identity provider; no activity endpoints are mocked.
 * Supply RAMUVI_ASYNC_BROWSER_FRONTEND pointing at a local production frontend. */
@EnabledIfEnvironmentVariable(named = "RAMUVI_ASYNC_BROWSER_FRONTEND", matches = "http://127\\.0\\.0\\.1:[0-9]+")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.student-identity.async-activities-enabled=true",
        "app.student-identity.classroom-join-links-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",

        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class AsyncActivityBrowserIT extends OidcHttpSupport {
    private static final int PROXY_PORT = freePort();
    private static final String ORIGIN = "http://127.0.0.1:" + PROXY_PORT;

    private static int freePort() {
        // Reserve a candidate outside Linux's usual ephemeral range: Spring's
        // RANDOM_PORT and the fake OIDC provider must not claim it first.
        for (int attempt = 0; attempt < 30; attempt++) {
            int candidate = java.util.concurrent.ThreadLocalRandom.current().nextInt(20000, 30000);
            try (var socket = new ServerSocket(candidate, 1, java.net.InetAddress.getLoopbackAddress())) {
                return socket.getLocalPort();
            } catch (java.io.IOException occupied) {
                // Try another loopback port, never stop an existing service.
            }
        }
        throw new IllegalStateException("No available test proxy port");
    }

    @DynamicPropertySource static void properties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, AsyncActivityBrowserIT.class);
        registry.add("app.student-identity.oidc.public-base-url", () -> ORIGIN);
    }

    @LocalServerPort int port;
    @Override int port() { return port; }
    @Autowired ClassroomService classrooms;
    @Autowired ClassroomRepository classroomRepository;
    @Autowired ActivityRepository activities;
    @Autowired JourneyService journeys;
    @Autowired JdbcTemplate jdbc;

    @ParameterizedTest
    @ValueSource(strings = {"chromium", "webkit"})
    void teacherPublishesLearnerSubmitsAndKeepsPublishedHistory(String engine) throws Exception {
        var room = classrooms.create("Turma async " + UUID.randomUUID(), null);
        classrooms.update(room.id(), room.name(), null, true, room.themeColor(), room.themeIcon(), true);
        var activity = new Activity(classroomRepository.findById(room.id()).orElseThrow(), "Prática de programação");
        activity.addQuestion(new ActivityQuestion(QuestionType.OPEN, "Explique a função.", QuestionDifficulty.EASY, 10, 0));
        var saved = activities.saveAndFlush(activity);
        UUID id = saved.getId();
        jdbc.update("update activities set time_limit_minutes=30 where id=?", id);
        var draft = journeys.create(new JourneyService.JourneyInput(room.id(), "Jornada da prática", null, List.of(
                new JourneyService.StageInput(null,"Entrega",null,id,JourneyUnlockRule.IMMEDIATE,
                        JourneyCompletionRule.ACTIVITY_SUBMITTED,null,"Prática",JourneyItemType.ACTIVITY,null),
                new JourneyService.StageInput(null,"Correção",null,id,JourneyUnlockRule.PREVIOUS_STAGE_COMPLETED,
                        JourneyCompletionRule.ACTIVITY_GRADED,null,"Prática",JourneyItemType.ACTIVITY,null))));
        var journey = journeys.publish(draft.id());
        String joinToken = issueLink(teacher(), room.id(), 7, false);
        var fixture = new java.util.HashMap<String,Object>(Map.of(
                "origin", ORIGIN, "backend", "http://127.0.0.1:" + port,
                "frontend", System.getenv("RAMUVI_ASYNC_BROWSER_FRONTEND"),
                "activityId", id, "roomId", room.id(), "roomName", room.name(), "joinToken", joinToken,
                "engine", engine, "teacherUser", TEACHER_USER, "teacherPassword", TEACHER_PASSWORD));
        fixture.put("journeyId", journey.id());
        Path root = Path.of("..").toAbsolutePath().normalize();
        try (var authorization = PROVIDER.browserAuthorization(GOOGLE, UUID.randomUUID().toString(),
                UUID.randomUUID() + "@school.example", "Aluno async sintético", ORIGIN + "/api/student-oidc/callback/google")) {
            String container = "ramuvi-async-browser-it-" + UUID.randomUUID();
            Process browser = new ProcessBuilder("docker", "run", "--rm", "--init", "--network", "host", "--ipc", "host",
                    "--name", container, "-i", "--volume", root + ":/workspace:ro", "--workdir", "/workspace/frontend",
                    "mcr.microsoft.com/playwright:v1.62.1-noble", "node", "e2e/support/async-real-http.mjs")
                    .redirectErrorStream(true).start();
            var output = new FutureTask<>(() -> new String(browser.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
            Thread.ofVirtual().start(output);
            try {
                try (var input = browser.getOutputStream()) {
                    input.write(JsonMapper.builder().build().writeValueAsBytes(fixture));
                }
                assertThat(browser.waitFor(150, TimeUnit.SECONDS)).as("browser fixture finished").isTrue();
                String evidence = output.get(5, TimeUnit.SECONDS);
                System.out.print(evidence);
                assertThat(browser.exitValue()).as("real HTTP browser scenario: %s", evidence).isZero();
            } finally {
                if (browser.isAlive()) {
                    browser.destroyForcibly();
                    // Exact UUID-named test container only; no other stack is touched.
                    var cleanup = new ProcessBuilder("docker", "rm", "-f", container)
                            .redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
                    cleanup.waitFor(10, TimeUnit.SECONDS);
                }
            }
        }
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?", Integer.class,id)).isEqualTo(1);
        UUID attempt = jdbc.queryForObject("select id from activity_submissions where activity_id=?", UUID.class,id);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='SUBMITTED'",Integer.class,attempt)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from submission_items where submission_id=?",Integer.class,attempt)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select content_json from submission_items where submission_id=?",String.class,attempt)).contains("encapsula comportamento");
        assertThat(jdbc.queryForObject("select status from activity_submissions where id=?",String.class,attempt)).isEqualTo("GRADED");
        assertThat(jdbc.queryForObject("select count(*) from journey_stage_progress where journey_stage_id in (select id from journey_stages where journey_id=?)",Integer.class,journey.id())).isZero();
        assertThat(jdbc.queryForObject("select count(*) from student_achievements where student_id in (select e.student_id from enrollments e join activity_submissions s on s.enrollment_id=e.id where s.id=?)",Integer.class,attempt)).isZero();
    }
}
