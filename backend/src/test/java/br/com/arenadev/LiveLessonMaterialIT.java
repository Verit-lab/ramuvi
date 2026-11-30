package br.com.arenadev;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.content.LearningResourceFormat;
import br.com.arenadev.content.LearningResourceService;
import br.com.arenadev.content.LearningResourceSourceType;
import br.com.arenadev.content.media.ContentAssetService;
import br.com.arenadev.content.share.LiveLessonMaterialService;
import br.com.arenadev.learning.placement.ArenaResourcePlacementService;
import br.com.arenadev.learning.presentation.MaterialPublicationService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.stage.LiveStageAudience;
import br.com.arenadev.stage.LiveStageService;
import br.com.arenadev.stage.LiveStageType;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LiveLessonMaterialIT {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, LiveLessonMaterialIT.class);
    }

    @Autowired ClassroomService classrooms;
    @Autowired StudentService students;
    @Autowired SessionService sessions;
    @Autowired SessionJoinService joins;
    @Autowired LearningResourceService resources;
    @Autowired ArenaResourcePlacementService placements;
    @Autowired MaterialPublicationService publications;
    @Autowired LiveLessonMaterialService materials;
    @Autowired LiveStageService stage;
    @Autowired ContentAssetService assets;
    @Autowired JdbcTemplate jdbc;
    @LocalServerPort int port;

    private record Lesson(UUID classroom, UUID session, UUID student, String code, String token) {}

    private Lesson lesson() {
        String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        var classroom = classrooms.create("Turma " + suffix, "LM" + suffix);
        var student = students.create("REG" + suffix, "Aluno " + suffix, null);
        classrooms.enroll(classroom.id(), student.id());
        var session = sessions.start(classroom.id(), "Aula", Set.of(student.id()));
        String code = joins.ensureCode(session.id()).code();
        return new Lesson(classroom.id(), session.id(), student.id(), code,
                joins.join(code, "REG" + suffix).token());
    }

    private LearningResourceService.LibraryResourceInput input(String body) {
        return new LearningResourceService.LibraryResourceInput(
                "Material da aula", "Resumo", body, LearningResourceFormat.MARKDOWN,
                LearningResourceSourceType.MANUAL, null, null, "Estudo", List.of(), "pt-BR");
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (token != null) builder.header("X-Participant-Token", token);
        return HttpClient.newHttpClient().send(builder.GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void releaseIsIndependentOfStageAndPinsSnapshotUntilExplicitUpdate() {
        Lesson lesson = lesson();
        UUID resource = resources.createLibrary(input("# Original")).id();
        placements.link(lesson.session(), resource);
        assertThat(materials.participantList(lesson.code(), lesson.token())).isEmpty();
        var first = materials.grant(lesson.session(), resource);
        assertThat(stage.version(lesson.session())).isZero();
        assertThat(materials.grant(lesson.session(), resource).id()).isEqualTo(first.id());
        assertThat(materials.participantList(lesson.code(), lesson.token()))
                .extracting(LiveLessonMaterialService.MaterialCard::id).containsExactly(first.id());
        var publication = publications.publish(lesson.session(),
                new MaterialPublicationService.PublishCommand(resource, 0L, UUID.randomUUID()));
        stage.activate(lesson.session(), new LiveStageService.ActivateCommand(
                LiveStageType.BOSS_BATTLE, null, LiveStageAudience.BOTH, true));
        assertThat(publications.current(lesson.session())).isNull();
        assertThatThrownBy(() -> publications.publicMaterial(lesson.code())).hasMessageContaining("404");
        assertThat(materials.content(lesson.code(), lesson.token(), first.id()).body()).contains("Original");
        resources.updateLibrary(resource, input("# Revisado"));
        assertThat(materials.content(lesson.code(), lesson.token(), first.id()).body()).contains("Original");
        var second = materials.grant(lesson.session(), resource);
        assertThat(second.id()).isNotEqualTo(first.id());
        assertThatThrownBy(() -> materials.content(lesson.code(), lesson.token(), first.id()))
                .hasMessageContaining("indisponível");
        assertThat(materials.content(lesson.code(), lesson.token(), second.id()).body()).contains("Revisado");
        long version = stage.version(lesson.session());
        materials.revoke(lesson.session(), second.id());
        materials.revoke(lesson.session(), second.id());
        assertThat(stage.version(lesson.session())).isEqualTo(version);
        assertThat(materials.participantList(lesson.code(), lesson.token())).isEmpty();
        assertThat(publication.id()).isNotNull();
    }

    @Test
    void participantHttpRequiresSessionTokenEnrollmentAndExactGrant() throws Exception {
        Lesson first = lesson();
        Lesson other = lesson();
        UUID resource = resources.createLibrary(input("# Restrito")).id();
        var grant = materials.grant(first.session(), resource);
        String path = "/api/join/" + first.code() + "/lesson-materials";
        var listed = get(path, first.token());
        assertThat(listed.statusCode()).isEqualTo(200);
        assertThat(listed.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(listed.body()).contains(grant.id().toString()).doesNotContain("snapshotId", "resourceId", "body");
        assertThat(get(path + "/" + grant.id(), first.token()).body()).contains("Restrito");
        assertThat(get(path, null).statusCode()).isNotEqualTo(200);
        assertThat(get(path, other.token()).statusCode()).isNotEqualTo(200);
        assertThat(get("/api/join/" + other.code() + "/lesson-materials/" + grant.id(),
                other.token()).statusCode()).isNotEqualTo(200);
        assertThat(get("/api/sessions/" + first.session() + "/lesson-materials", first.token()).statusCode())
                .isNotEqualTo(200);
        classrooms.setEnrollmentActive(first.classroom(), first.student(), false);
        assertThat(get(path, first.token()).statusCode()).isNotEqualTo(200);
        classrooms.setEnrollmentActive(first.classroom(), first.student(), true);
        // An invalidated code is not rescued by a valid participant token.
        assertThat(get("/api/join/INVALIDCODE/lesson-materials/" + grant.id(), first.token()).statusCode())
                .isNotEqualTo(200);
        sessions.finish(first.session());
        assertThat(get(path + "/" + grant.id(), first.token()).statusCode()).isNotEqualTo(200);
        assertThat(materials.teacherList(first.session())).isEmpty();
    }

    @Test
    void concurrentGrantAndArchiveCannotResurrectAccessAfterRestore() throws Exception {
        Lesson lesson = lesson();
        UUID resource = resources.createLibrary(input("# Concorrência")).id();
        var ready = new java.util.concurrent.CountDownLatch(1);
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var grant = pool.submit(() -> {
                ready.await();
                try { materials.grant(lesson.session(), resource); }
                catch (br.com.arenadev.shared.ResourceNotFoundException archived) {
                    // Archival won the lock: rejecting the grant is correct.
                }
                return null;
            });
            var archive = pool.submit(() -> {
                ready.await();
                resources.archiveLibrary(resource);
                return null;
            });
            ready.countDown();
            grant.get(15, java.util.concurrent.TimeUnit.SECONDS);
            archive.get(15, java.util.concurrent.TimeUnit.SECONDS);
        }
        resources.restoreLibrary(resource);
        assertThat(materials.participantList(lesson.code(), lesson.token())).isEmpty();
    }

    @Test
    void archivePermanentlyRevokesAndMediaUsesExactSnapshotAuthorization() throws Exception {
        Lesson lesson = lesson();
        var referenced = assets.store(ContentAssetService.TEACHER_OWNER, "material".getBytes(),
                "image/png", 1, 1);
        var unrelated = assets.store(ContentAssetService.TEACHER_OWNER, "unrelated".getBytes(),
                "image/png", 1, 1);
        UUID resource = resources.createLibrary(input("# Figura\n\n![figura](ramuvi-asset:" + referenced.id() + ")")).id();
        var grant = materials.grant(lesson.session(), resource);
        String path = "/api/join/" + lesson.code() + "/lesson-materials/" + grant.id() + "/assets/";
        var image = get(path + referenced.id(), lesson.token());
        assertThat(image.statusCode()).isEqualTo(200);
        assertThat(image.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(get(path + unrelated.id(), lesson.token()).statusCode()).isEqualTo(404);
        resources.archiveLibrary(resource);
        assertThat(get(path + referenced.id(), lesson.token()).statusCode()).isNotEqualTo(200);
        resources.restoreLibrary(resource);
        assertThat(materials.participantList(lesson.code(), lesson.token())).isEmpty();
        assertThat(get(path + referenced.id(), lesson.token()).statusCode()).isNotEqualTo(200);
        var fresh = materials.grant(lesson.session(), resource);
        assertThat(fresh.id()).isNotEqualTo(grant.id());
        assertThat(fresh.snapshotId()).isEqualTo(grant.snapshotId());
    }
}
