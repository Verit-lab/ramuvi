package br.com.arenadev.content.media;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.content.LearningResourceFormat;
import br.com.arenadev.content.LearningResourceService;
import br.com.arenadev.content.LearningResourceSourceType;
import br.com.arenadev.learning.presentation.MaterialPublicationService;
import br.com.arenadev.learning.placement.ArenaResourcePlacementService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** v0.13.0 I2 (ADR-0081): persistence, integrity, quota and contextual authorization of media. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.teacher.username=media-teacher", "app.teacher.password=media-password",
        "app.media.owner-quota-bytes=4096", "app.media.min-free-bytes=0"
})
class ContentMediaIT {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, ContentMediaIT.class);
    }

    @Autowired ContentAssetService assets;
    @Autowired MediaStore store;
    @Autowired LearningResourceService resources;
    @Autowired ClassroomService classrooms;
    @Autowired SessionService sessions;
    @Autowired ArenaResourcePlacementService placements;
    @Autowired MaterialPublicationService publications;
    @Autowired SessionJoinService join;
    @Autowired JdbcTemplate jdbc;
    @Value("${app.media.root}") String mediaRoot;
    @LocalServerPort int port;

    private HttpClient teacher;
    private String csrfToken;

    @BeforeEach
    void authenticate() throws Exception {
        jdbc.update("delete from content_assets");
        CookieManager cookies = new CookieManager();
        cookies.setCookiePolicy(CookiePolicy.ACCEPT_ALL);
        teacher = HttpClient.newBuilder().cookieHandler(cookies).build();
        String csrf = send(teacher, "GET", "/api/auth/csrf", null).body();
        csrfToken = csrf.replaceFirst(".*\"token\":\"([^\"]+)\".*", "$1");
        assertThat(send(teacher, "POST", "/api/auth/login",
                "{\"username\":\"media-teacher\",\"password\":\"media-password\"}").statusCode()).isEqualTo(200);
    }

    private static byte[] bytes(String seed) {
        return ("ramuvi-media-" + seed).getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    @Test
    void fileExistsWithVerifiedHashBeforeTheRowAndRepeatedUploadIsIdempotent() throws Exception {
        var first = assets.store(ContentAssetService.TEACHER_OWNER, bytes("a"), "image/png", 1, 1);
        var again = assets.store(ContentAssetService.TEACHER_OWNER, bytes("a"), "image/png", 1, 1);
        assertThat(again.id()).isEqualTo(first.id());

        String sha = jdbc.queryForObject("select sha256 from content_assets where id=?", String.class, first.id());
        assertThat(store.exists(sha)).isTrue();
        assertThat(store.verify(sha)).isTrue();
        Path object = Path.of(mediaRoot, "objects", sha.substring(0, 2), sha.substring(2, 4), sha);
        assertThat(Files.readAllBytes(object)).isEqualTo(bytes("a"));
        assertThat(Files.isWritable(object)).isFalse();
        try (var temporary = Files.list(Path.of(mediaRoot, "tmp"))) {
            assertThat(temporary.toList()).isEmpty();
        }

        // Same bytes for another owner: new logical id, one physical object (dedup is invisible).
        var other = assets.store("other-owner", bytes("a"), "image/png", 1, 1);
        assertThat(other.id()).isNotEqualTo(first.id());
        assertThat(jdbc.queryForObject("select count(distinct sha256) from content_assets", Integer.class)).isEqualTo(1);
    }

    @Test
    void concurrentUploadsOfTheSameBytesProduceOneAsset() throws Exception {
        try (var pool = Executors.newFixedThreadPool(6)) {
            List<Callable<UUID>> uploads = java.util.stream.IntStream.range(0, 6)
                    .<Callable<UUID>>mapToObj(i -> () -> assets.store(
                            ContentAssetService.TEACHER_OWNER, bytes("same"), "image/png", 1, 1).id())
                    .toList();
            Set<UUID> ids = new java.util.HashSet<>();
            for (var result : pool.invokeAll(uploads)) ids.add(result.get());
            assertThat(ids).hasSize(1);
        }
    }

    @Test
    void quotaIsEnforcedPerOwner() {
        assets.store(ContentAssetService.TEACHER_OWNER, new byte[4000], "image/png", 1, 1);
        assertThatThrownBy(() -> assets.store(ContentAssetService.TEACHER_OWNER, new byte[200], "image/png", 1, 1))
                .hasMessageContaining("Limite de armazenamento");
    }

    @Test
    void contentCannotReferenceUnknownMediaAndKnownMediaIsAccepted() {
        UUID unknown = UUID.randomUUID();
        assertThatThrownBy(() -> library("# T\n\n![x](ramuvi-asset:" + unknown + ")"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("imagens que não existem");
        // Inside code it is text, not a reference.
        assertThat(library("# T\n\n```\n![x](ramuvi-asset:" + unknown + ")\n```").id()).isNotNull();
        var asset = assets.store(ContentAssetService.TEACHER_OWNER, bytes("ok"), "image/png", 2, 2);
        assertThat(library("# T\n\n![Figura](" + asset.reference() + " \"Legenda\")").body()).contains(asset.reference());
    }

    @Test
    void teacherReadsOwnMediaWithSafeHeadersAndAnonymousCannot() throws Exception {
        var asset = assets.store(ContentAssetService.TEACHER_OWNER, bytes("teacher"), "image/png", 1, 1);
        var response = send(teacher, "GET", "/api/media/assets/" + asset.id(), null);
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.body()).isEqualTo("ramuvi-media-teacher");
        assertThat(response.headers().firstValue("Content-Type")).hasValue("image/png");
        assertThat(response.headers().firstValue("X-Content-Type-Options")).hasValue("nosniff");
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store", "private");
        assertThat(response.headers().firstValue("Content-Security-Policy").orElse("")).contains("sandbox", "default-src 'none'");
        assertThat(send(teacher, "GET", "/api/media/assets/" + UUID.randomUUID(), null).statusCode()).isEqualTo(404);

        var anonymous = HttpClient.newHttpClient();
        assertThat(send(anonymous, "GET", "/api/media/assets/" + asset.id(), null).statusCode()).isIn(401, 403);
    }

    @Test
    void projectorServesOnlyMediaOfTheActivePublicationAndStopsAfterWithdrawal() throws Exception {
        var shown = assets.store(ContentAssetService.TEACHER_OWNER, bytes("shown"), "image/png", 1, 1);
        var foreign = assets.store(ContentAssetService.TEACHER_OWNER, bytes("foreign"), "image/png", 1, 1);
        library("# Outro\n\n![y](" + foreign.reference() + ")");

        String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        var classroom = classrooms.create("Midia " + suffix, "MD" + suffix);
        var session = sessions.start(classroom.id(), "Aula", Set.of());
        var resource = library("# SQL\n\n![Diagrama](" + shown.reference() + ")\n\n## SELECT\nTexto");
        placements.link(session.id(), resource.id());
        String code = join.ensureCode(session.id()).code();
        var publication = publications.publish(session.id(),
                new MaterialPublicationService.PublishCommand(resource.id(), 0L, UUID.randomUUID()));

        var anonymous = HttpClient.newHttpClient();
        String base = "/api/projector/" + code + "/material/assets/";
        var ok = send(anonymous, "GET", base + shown.id(), null);
        assertThat(ok.statusCode()).isEqualTo(200);
        assertThat(ok.body()).isEqualTo("ramuvi-media-shown");
        // Knowing another asset id is not enough: it is not referenced by this publication.
        assertThat(send(anonymous, "GET", base + foreign.id(), null).statusCode()).isEqualTo(404);
        assertThat(send(anonymous, "GET", "/api/projector/WRONG1/material/assets/" + shown.id(), null).statusCode()).isEqualTo(404);

        publications.withdraw(session.id(), new MaterialPublicationService.WithdrawCommand(
                publication.id(), publication.publishedStageVersion(), UUID.randomUUID()));
        assertThat(send(anonymous, "GET", base + shown.id(), null).statusCode()).isEqualTo(404);
    }

    @Test
    void missingFileAnswersTheSameNotFound() throws Exception {
        var asset = assets.store(ContentAssetService.TEACHER_OWNER, bytes("gone"), "image/png", 1, 1);
        String sha = jdbc.queryForObject("select sha256 from content_assets where id=?", String.class, asset.id());
        Path object = Path.of(mediaRoot, "objects", sha.substring(0, 2), sha.substring(2, 4), sha);
        object.toFile().setWritable(true);
        Files.delete(object);
        assertThat(send(teacher, "GET", "/api/media/assets/" + asset.id(), null).statusCode()).isEqualTo(404);
    }

    @Test
    void teacherUploadIsValidatedReencodedAndProtectedByRoleAndCsrf() throws Exception {
        var image = new java.awt.image.BufferedImage(12, 9, java.awt.image.BufferedImage.TYPE_INT_ARGB);
        var png = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "png", png);

        var created = upload(teacher, csrfToken, "foto.png", "image/png", png.toByteArray());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        assertThat(created.body()).contains("\"mimeType\":\"image/png\"", "\"width\":12", "\"height\":9",
                "\"reference\":\"ramuvi-asset:").doesNotContain("sha256", "storage", mediaRoot);
        String id = created.body().replaceFirst(".*\"id\":\"([^\"]+)\".*", "$1");
        assertThat(send(teacher, "GET", "/api/media/assets/" + id, null).statusCode()).isEqualTo(200);

        // Declared type and extension are ignored: an HTML file named .png is refused.
        var disguised = upload(teacher, csrfToken, "foto.png", "image/png",
                "<html><script>alert(1)</script></html>".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(disguised.statusCode()).isEqualTo(400);
        assertThat(disguised.body()).contains("Formato não suportado");

        assertThat(upload(HttpClient.newHttpClient(), null, "a.png", "image/png", png.toByteArray()).statusCode())
                .isIn(401, 403);
        assertThat(upload(teacher, null, "a.png", "image/png", png.toByteArray()).statusCode())
                .as("CSRF required").isEqualTo(403);
    }

    @Test
    void svgUploadIsRebuiltFromTheAllowlistAndServedSandboxed() throws Exception {
        String hostile = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 40 20\" onload=\"alert(1)\">"
                + "<script>alert(2)</script><rect width=\"40\" height=\"20\" fill=\"#075F60\"/></svg>";
        var created = upload(teacher, csrfToken, "diagrama.png", "image/png",
                hostile.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        assertThat(created.body()).contains("\"mimeType\":\"image/svg+xml\"", "\"width\":40", "\"height\":20");
        String id = created.body().replaceFirst(".*\"id\":\"([^\"]+)\".*", "$1");
        var served = send(teacher, "GET", "/api/media/assets/" + id, null);
        assertThat(served.statusCode()).isEqualTo(200);
        assertThat(served.headers().firstValue("Content-Type")).hasValue("image/svg+xml");
        assertThat(served.headers().firstValue("Content-Security-Policy").orElse("")).contains("sandbox");
        assertThat(served.body()).contains("<rect").doesNotContain("script", "onload", "alert");

        var xxe = upload(teacher, csrfToken, "x.svg", "image/svg+xml", ("<?xml version=\"1.0\"?><!DOCTYPE svg [<!ENTITY x "
                + "SYSTEM \"file:///etc/passwd\">]><svg xmlns=\"http://www.w3.org/2000/svg\"><text>&x;</text></svg>")
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(xxe.statusCode()).isEqualTo(400);
        assertThat(xxe.body()).doesNotContain("root:");
    }

    private HttpResponse<String> upload(HttpClient client, String csrf, String name, String type, byte[] content)
            throws Exception {
        String boundary = "ramuvi" + UUID.randomUUID();
        var body = new java.io.ByteArrayOutputStream();
        body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + name
                + "\"\r\nContent-Type: " + type + "\r\n\r\n").getBytes(java.nio.charset.StandardCharsets.UTF_8));
        body.write(content);
        body.write(("\r\n--" + boundary + "--\r\n").getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/media/assets"))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()));
        if (csrf != null) request.header("X-XSRF-TOKEN", csrf);
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private LearningResourceService.ResourceView library(String body) {
        return resources.createLibrary(new LearningResourceService.LibraryResourceInput(
                "Material " + UUID.randomUUID(), null, body, LearningResourceFormat.MARKDOWN,
                LearningResourceSourceType.MANUAL, null, null, null, List.of(), "pt-BR"));
    }

    private HttpResponse<String> send(HttpClient client, String method, String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json");
        if (csrfToken != null) request.header("X-XSRF-TOKEN", csrfToken);
        return client.send(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
}
