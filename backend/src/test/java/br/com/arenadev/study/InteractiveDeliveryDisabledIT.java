package br.com.arenadev.study;

import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.identity.account.VerifiedStudentStudyService;
import br.com.arenadev.journey.*;
import br.com.arenadev.support.SharedPostgres;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

/**
 * I6b.0 characterization with the production default (no interactive flags → DISABLED):
 * B02 (cross IDs, revocation), B04 (default mode), B05 (no progress from unavailable
 * interactive stage), B08 partial (no-store/private), and effective isolation of the
 * verified-account read boundary. Synthetic data only.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class InteractiveDeliveryDisabledIT extends InteractiveDeliveryFixture {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, InteractiveDeliveryDisabledIT.class);
    }

    @LocalServerPort int port;
    @Autowired VerifiedStudentStudyService verified;
    @Autowired InteractiveResourceService resources;
    @MockitoSpyBean JourneyInteractiveCompositionService composition;
    private final HttpClient http = HttpClient.newHttpClient();
    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void conventionalStudyKeepsWorkingAndEveryStudyResponseIsPrivateNoStore() throws Exception {
        Learner learner = learner();
        var journey = published(learner.classroomId(), "# Um\n\nTexto.", "# Dois\n\nTexto.");
        UUID first = journey.stages().getFirst().id();
        String base = "/api/learn/journeys/" + journey.id();

        for (var response : List.of(get("/api/learn/journeys", learner.legacyToken()),
                get(base, learner.legacyToken()),
                get(base + "/contents/" + first, learner.legacyToken()),
                post(base + "/contents/" + first + "/start", learner.legacyToken()),
                post(base + "/contents/" + first + "/complete", learner.legacyToken()))) {
            assertThat(response.statusCode()).as(response.uri().toString()).isEqualTo(200);
            assertPrivateNoStore(response);
        }
        JsonNode detail = json.readTree(get(base + "/contents/" + first, learner.legacyToken()).body());
        assertThat(detail.path("interactiveStatus").asText()).isEqualTo("NONE");
        assertThat(detail.path("interactive")).isEmpty();
        assertThat(detail.path("interactiveNotice").isNull()).isTrue();
        assertThat(completedRows(first)).isEqualTo(1);
    }

    @Test
    void crossIdsAndRevokedEnrollmentAreRejectedWithoutCaching() throws Exception {
        Learner learner = learner();
        Learner other = learner();
        var own = published(learner.classroomId(), "# Própria");
        var foreign = published(other.classroomId(), "# Alheia");
        UUID foreignStage = foreign.stages().getFirst().id();

        // Stage of another Journey under an authorized Journey id, and a foreign Journey.
        var crossed = get("/api/learn/journeys/" + own.id() + "/contents/" + foreignStage, learner.legacyToken());
        assertThat(crossed.statusCode()).isEqualTo(404);
        assertPrivateNoStore(crossed);
        var foreignRead = get("/api/learn/journeys/" + foreign.id() + "/contents/" + foreignStage, learner.legacyToken());
        assertThat(foreignRead.statusCode()).isEqualTo(404);
        assertPrivateNoStore(foreignRead);
        var foreignComplete = post("/api/learn/journeys/" + foreign.id() + "/contents/" + foreignStage + "/complete",
                learner.legacyToken());
        assertThat(foreignComplete.statusCode()).isEqualTo(404);
        assertThat(progressRows(foreignStage)).isZero();
        assertThatThrownBy(() -> verified.content(own.id(), foreignStage,
                learner.identity().issuer(), learner.identity().subject()))
                .isInstanceOf(ResponseStatusException.class);

        // Revocation is checked at every request (authorization point = request).
        classrooms.remove(learner.classroomId(), learner.studentId());
        classrooms.remove(learner.classroomId(), learner.deviceStudentId());
        UUID ownStage = own.stages().getFirst().id();
        assertThatThrownBy(() -> verified.content(own.id(), ownStage,
                learner.identity().issuer(), learner.identity().subject()))
                .isInstanceOf(ResponseStatusException.class);
        var revoked = get("/api/learn/journeys/" + own.id() + "/contents/" + ownStage, learner.legacyToken());
        assertThat(revoked.statusCode()).isGreaterThanOrEqualTo(400);
        assertThat(revoked.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(progressRows(ownStage)).isZero();
    }

    @Test
    void interactiveStageIsExplicitlyUnavailableAndNeverProducesProgress() throws Exception {
        Learner learner = learner();
        var journey = published(learner.classroomId(), "# Antes\n\nTexto concluído.", "# Depois\n\nConvencional.");
        UUID first = journey.stages().getFirst().id();
        UUID second = journey.stages().get(1).id();
        String base = "/api/learn/journeys/" + journey.id() + "/contents/";
        // Same student as the X-Study-Token below (the classmate without an account).
        assertThat(post(base + first + "/complete", learner.legacyToken()).statusCode()).isEqualTo(200);
        addMarker(journey, 0);

        var read = get(base + first, learner.legacyToken());
        assertThat(read.statusCode()).isEqualTo(200);
        assertPrivateNoStore(read);
        JsonNode detail = json.readTree(read.body());
        assertThat(detail.path("interactiveStatus").asText()).isEqualTo("UNAVAILABLE");
        assertThat(detail.path("interactiveNotice").asText()).isNotBlank();
        assertThat(detail.path("interactive")).isEmpty();
        assertThat(detail.path("body").asText()).contains("Texto convencional.");

        for (String action : List.of("/start", "/complete")) {
            var refused = post(base + first + action, learner.legacyToken());
            assertThat(refused.statusCode()).as(action).isEqualTo(409);
            assertPrivateNoStore(refused);
            JsonNode error = json.readTree(refused.body());
            assertThat(error.path("code").asText()).isEqualTo("INTERACTIVE_UNAVAILABLE");
            assertThat(error.path("message").asText()).isEqualTo(detail.path("interactiveNotice").asText());
        }
        assertThatThrownBy(() -> verified.complete(journey.id(), first,
                learner.identity().issuer(), learner.identity().subject()))
                .isInstanceOf(InteractiveUnavailableException.class);
        // Historical completion is preserved, not invalidated; conventional stage still works.
        assertThat(completedRows(first)).isEqualTo(1);
        assertThat(post(base + second + "/complete", learner.legacyToken()).statusCode()).isEqualTo(200);
        assertThat(completedRows(second)).isEqualTo(1);

        // A never-started interactive stage gains no progress row at all.
        var fresh = published(learner.classroomId(), "# Nova\n\nTexto.");
        UUID freshStage = fresh.stages().getFirst().id();
        addMarker(fresh, 0);
        assertThat(post("/api/learn/journeys/" + fresh.id() + "/contents/" + freshStage + "/start",
                learner.legacyToken()).statusCode()).isEqualTo(409);
        assertThat(post("/api/learn/journeys/" + fresh.id() + "/contents/" + freshStage + "/complete",
                learner.legacyToken()).statusCode()).isEqualTo(409);
        assertThat(progressRows(freshStage)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from student_journey_stage_progress where journey_stage_id=?",
                Integer.class, freshStage)).isZero();
    }

    @Test
    void defaultModeRefusesInteractivePublicationAndShowsPreviewAsUnavailable() {
        var classroom = classroomRepository.save(new br.com.arenadev.classroom.Classroom("Rascunho I6b",
                "I6BD-" + UUID.randomUUID().toString().substring(0, 8)));
        var draft = journeys.create(new JourneyService.JourneyInput(classroom.getId(), "Rascunho", null,
                List.of(new JourneyService.StageInput(null, "Etapa", null, null, JourneyUnlockRule.IMMEDIATE,
                        JourneyCompletionRule.MANUAL, null, null, JourneyItemType.CONTENT, null))));
        UUID stage = draft.stages().getFirst().id();
        var resource = resources.create(("{\"version\":1,\"title\":\"Sintético\",\"states\":[],"
                + "\"components\":[{\"id\":\"intro\",\"kind\":\"text\",\"text\":\"Teste\"}]}").getBytes(StandardCharsets.UTF_8));
        var current = composition.get(draft.id(), stage);
        composition.replace(draft.id(), stage, new JourneyInteractiveCompositionService.Input(current.updatedAt(),
                List.of(new JourneyInteractiveCompositionService.Binding("main", resource.resourceId(), resource.revision()))));

        var preview = study.previewContent(draft.id(), stage);
        assertThat(preview.interactiveStatus()).isEqualTo(JourneyStudyService.InteractiveStatus.UNAVAILABLE);
        assertThat(preview.interactive()).isEmpty();
        assertThat(preview.interactiveNotice()).isNotBlank();
        assertThatThrownBy(() -> journeys.publish(draft.id()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("não está habilitada");
        assertThat(journeys.get(draft.id()).status()).isEqualTo(JourneyStatus.DRAFT);
    }

    @Test
    void verifiedAccountReadRunsInRepeatableReadSnapshot() throws Exception {
        Learner learner = learner();
        var journey = published(learner.classroomId(), "# Isolamento");
        UUID stage = journey.stages().getFirst().id();
        List<String> isolation = new CopyOnWriteArrayList<>();
        doAnswer(invocation -> {
            isolation.add(jdbc.queryForObject("show transaction_isolation", String.class));
            return invocation.callRealMethod();
        }).when(composition).hasStageBindings(any());

        verified.content(journey.id(), stage, learner.identity().issuer(), learner.identity().subject());
        study.content(journey.id(), stage, learner.device());
        assertThat(isolation).containsExactly("repeatable read", "repeatable read");
    }

    private static void assertPrivateNoStore(HttpResponse<String> response) {
        String cache = response.headers().firstValue("Cache-Control").orElse("");
        assertThat(cache).as(response.uri() + " " + response.statusCode()).contains("no-store").contains("private");
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("X-Study-Token", token).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> post(String path, String token) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("X-Study-Token", token).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.ofString());
    }
}
