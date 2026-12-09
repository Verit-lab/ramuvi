package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.content.*;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.content.media.ContentAssetService;
import br.com.arenadev.journey.*;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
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
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.FutureTask;

import static org.assertj.core.api.Assertions.assertThat;

/** Opt-in, isolated browser/HTTP contract: real backend, PostgreSQL and OIDC callback.
 * The only substituted service is the identity provider; no study endpoints are mocked.
 * Supply RAMUVI_OFFLINE_BROWSER_FRONTEND pointing at a local production frontend. */
@EnabledIfEnvironmentVariable(named = "RAMUVI_OFFLINE_BROWSER_FRONTEND", matches = "http://127\\.0\\.0\\.1:[0-9]+")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.student-identity.offline-download-enabled=true",
        "app.student-identity.classroom-join-links-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.interactive.enabled=true", "app.interactive.mode=ENABLED",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class SelectiveOfflineBrowserIT extends OidcHttpSupport {
    private static final int PROXY_PORT = freePort();
    private static final String ORIGIN = "http://127.0.0.1:" + PROXY_PORT;

    private static int freePort() {
        try (var socket = new ServerSocket(0, 1, java.net.InetAddress.getLoopbackAddress())) {
            return socket.getLocalPort();
        } catch (java.io.IOException error) {
            throw new IllegalStateException(error);
        }
    }

    @DynamicPropertySource static void properties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SelectiveOfflineBrowserIT.class);
        registry.add("app.student-identity.oidc.public-base-url", () -> ORIGIN);
    }

    @LocalServerPort int port;
    @Override int port() { return port; }
    @Autowired ClassroomService classrooms;
    @Autowired ClassroomRepository classroomRepository;
    @Autowired LearningResourceRepository materials;
    @Autowired InteractiveResourceService simulations;
    @Autowired JourneyInteractiveCompositionService composition;
    @Autowired JourneyService journeys;
    @Autowired ContentAssetService assets;
    @Autowired JdbcTemplate jdbc;

    private JourneyService.StageInput stage(UUID room, String title, String body, String chapter) {
        UUID resource = null;
        if (body != null) {
            var material = new LearningResource(classroomRepository.findById(room).orElseThrow(), title);
            material.update(title, null, body, LearningResourceFormat.MARKDOWN, LearningResourceSourceType.MANUAL, null, null);
            resource = materials.save(material).getId();
        }
        return new JourneyService.StageInput(null, title, null, null, JourneyUnlockRule.IMMEDIATE,
                JourneyCompletionRule.MANUAL, null, chapter, JourneyItemType.CONTENT, resource);
    }

    @Test
    void offlineReaderWithRealOidcAndRevisionBoundReplay() throws Exception {
        var room = classrooms.create("Browser offline " + UUID.randomUUID(), "BROW" + UUID.randomUUID().toString().substring(0, 8));
        classrooms.update(room.id(), room.name(), room.code(), true, room.themeColor(), room.themeIcon(), true);
        var image = assets.store(ContentAssetService.TEACHER_OWNER, Base64.getDecoder().decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
                "image/png", 1, 1);
        var draft = journeys.create(new JourneyService.JourneyInput(room.id(), "Jornada real offline", null, List.of(
                stage(room.id(), "Etapa convencional A", "# Teoria A\n\nPRIMEIRO_TEXTO", "Liberado"),
                stage(room.id(), "Etapa convencional B", "# Teoria B\n\nSEGUNDO_TEXTO", "Liberado"),
                stage(room.id(), "Etapa híbrida", "# Teoria híbrida\n\nTEXTO_HIBRIDO\n\n![Figura real offline](" + image.reference() + ")\n\n```ramuvi-interactive\nmain\n```", "Liberado"),
                stage(room.id(), "Etapa simulador", null, "Liberado"),
                stage(room.id(), "Etapa bloqueada", "CONTEUDO_PRIVADO_BLOQUEADO", "Bloqueado")
        ), false, true));
        var pin = simulations.create("""
                {"version":1,"title":"Pin","states":[],"components":[{"id":"text","kind":"text","text":"JSON_NUNCA_OFFLINE"}]}
                """.getBytes(StandardCharsets.UTF_8));
        for (int i : List.of(2, 3)) {
            UUID id = draft.stages().get(i).id();
            var current = composition.get(draft.id(), id);
            composition.replace(draft.id(), id, new JourneyInteractiveCompositionService.Input(current.updatedAt(),
                    List.of(new JourneyInteractiveCompositionService.Binding("main", pin.resourceId(), pin.revision()))));
        }
        journeys.publish(draft.id());
        journeys.changeRelease(draft.id(), 1);
        String joinToken = issueLink(teacher(), room.id(), 7, false);
        var fixture = Map.of(
                "origin", ORIGIN, "backend", "http://127.0.0.1:" + port,
                "frontend", System.getenv("RAMUVI_OFFLINE_BROWSER_FRONTEND"),
                "journeyId", draft.id(), "roomId", room.id(), "joinToken", joinToken,
                "firstId", draft.stages().getFirst().id(), "secondId", draft.stages().get(1).id(),
                "teacherUser", TEACHER_USER, "teacherPassword", TEACHER_PASSWORD);
        Path root = Path.of("..").toAbsolutePath().normalize();
        try (var authorization = PROVIDER.browserAuthorization(GOOGLE, UUID.randomUUID().toString(),
                UUID.randomUUID() + "@school.example", "Aluno browser sintético", ORIGIN + "/api/student-oidc/callback/google")) {
            String container = "ramuvi-offline-browser-it-" + UUID.randomUUID();
            Process browser = new ProcessBuilder("docker", "run", "--rm", "--init", "--network", "host", "--ipc", "host",
                    "--name", container, "-i", "--volume", root + ":/workspace:ro", "--workdir", "/workspace/frontend",
                    "mcr.microsoft.com/playwright:v1.65.2-noble", "node", "e2e/support/offline-real-http.mjs")
                    .redirectErrorStream(true).start();
            var output = new FutureTask<>(() -> new String(browser.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
            Thread.ofVirtual().start(output);
            try {
                try (var input = browser.getOutputStream()) {
                    input.write(JsonMapper.builder().build().writeValueAsBytes(fixture));
                }
                assertThat(browser.waitFor(120, TimeUnit.SECONDS)).as("browser fixture finished").isTrue();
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
        assertThat(jdbc.queryForObject("select count(*) from journey_stage_progress where journey_stage_id=? and completed_at is not null",
                Integer.class, draft.stages().getFirst().id())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from journey_stage_progress where journey_stage_id=? and completed_at is not null",
                Integer.class, draft.stages().get(1).id())).isZero();
    }
}
