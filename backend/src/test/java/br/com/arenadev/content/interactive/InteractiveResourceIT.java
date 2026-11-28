package br.com.arenadev.content.interactive;

import br.com.arenadev.shared.ResourceNotFoundException;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.interactive.enabled=true", "app.teacher.username=test-teacher", "app.teacher.password=test-password"
})
class InteractiveResourceIT {
    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, InteractiveResourceIT.class);
    }

    @Autowired InteractiveResourceService service;
    @Autowired JdbcTemplate jdbc;
    @Autowired br.com.arenadev.journey.JourneyService journeys;
    @Autowired br.com.arenadev.classroom.ClassroomRepository classrooms;
    @Autowired org.springframework.session.SessionRepository<?> sessions;
    @LocalServerPort int port;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static String document(String title) {
        return "{\"version\":1,\"title\":\"" + title + "\",\"states\":[],\"components\":[{\"id\":\"intro\",\"kind\":\"text\",\"text\":\"Material\"}]}";
    }
    private static byte[] bytes(String title) { return document(title).getBytes(StandardCharsets.UTF_8); }

    @Test
    void identicalActiveImportsAndFormattingOnlyEditsReuseOriginal() {
        var first = service.importOrReuse(bytes("Deduplicação"));
        assertThat(first.reused()).isFalse();
        String reordered = "{\"components\":[{\"text\":\"Material\",\"kind\":\"text\",\"id\":\"intro\"}], \"states\":[], \"title\":\"Deduplicação\", \"version\":1}";
        var duplicate = service.importOrReuse(reordered.getBytes(StandardCharsets.UTF_8));
        assertThat(duplicate.reused()).isTrue();
        assertThat(duplicate.revision().resourceId()).isEqualTo(first.revision().resourceId());
        assertThat(service.revise(first.revision().resourceId(),1,reordered.getBytes(StandardCharsets.UTF_8)).revision()).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from interactive_resource_revisions where resource_id=?",Integer.class,first.revision().resourceId())).isEqualTo(1);
        service.archive(first.revision().resourceId(),true);
        var fresh = service.importOrReuse(bytes("Deduplicação"));
        assertThat(fresh.reused()).isFalse();
        assertThat(fresh.revision().resourceId()).isNotEqualTo(first.revision().resourceId());
    }

    @Test
    void concurrentIdenticalImportsShareOneActiveResource() throws Exception {
        var start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var a = workers.submit(() -> {start.await();return service.importOrReuse(bytes("Concorrência dedup"));});
            var b = workers.submit(() -> {start.await();return service.importOrReuse(bytes("Concorrência dedup"));});
            start.countDown();
            var first=a.get(15,TimeUnit.SECONDS);
            var second=b.get(15,TimeUnit.SECONDS);
            assertThat(first.revision().resourceId()).isEqualTo(second.revision().resourceId());
            assertThat(first.reused()).isNotEqualTo(second.reused());
        }
    }

    @Test
    void revisionsAreImmutableIdempotentAndIntegrityChecked() throws Exception {
        var first = service.create(bytes("Primeira"));
        assertThat(first.revision()).isEqualTo(1);
        assertThat(first.sha256()).isEqualTo(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(first.documentJson().getBytes(StandardCharsets.UTF_8))));
        assertThat(service.revise(first.resourceId(), 1, bytes("Primeira")).revision()).isEqualTo(1);
        var second = service.revise(first.resourceId(), 1, bytes("Segunda"));
        assertThat(second.revision()).isEqualTo(2);
        assertThat(service.read(first.resourceId(), 1).documentJson()).isEqualTo(first.documentJson());
        assertThatThrownBy(() -> service.revise(first.resourceId(), 1, bytes("Terceira"))).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> jdbc.update("update interactive_resource_revisions set document_json=document_json where resource_id=?", first.resourceId())).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("delete from interactive_resource_revisions where resource_id=?", first.resourceId())).isInstanceOf(DataIntegrityViolationException.class);
        service.archive(first.resourceId(), true);
        assertThat(service.list(true)).anyMatch(row -> row.id().equals(first.resourceId()));
        assertThat(service.list(false)).noneMatch(row -> row.id().equals(first.resourceId()));
        assertThatThrownBy(() -> service.revise(first.resourceId(), 2, bytes("Terceira"))).isInstanceOf(IllegalStateException.class);
        service.archive(first.resourceId(), false);
        assertThat(service.revise(first.resourceId(), 2, bytes("Terceira")).revision()).isEqualTo(3);
    }

    @Test
    void missingForeignAndInvalidPersistedPayloadAreNotFound() {
        UUID foreign = UUID.randomUUID();
        jdbc.update("insert into interactive_resources(id,owner_ref) values (?,'foreign-synthetic')", foreign);
        assertThatThrownBy(() -> service.latest(foreign)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.latest(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.revise(foreign, 1, bytes("Forbidden"))).isInstanceOf(ResourceNotFoundException.class);
        UUID corrupted = UUID.randomUUID();
        jdbc.update("insert into interactive_resources(id,owner_ref) values (?,'teacher')", corrupted);
        jdbc.update("insert into interactive_resource_revisions(resource_id,revision,contract_version,document_json,size_bytes,sha256) values (?,1,1,'{}',2,?)", corrupted, "0".repeat(64));
        assertThatThrownBy(() -> service.read(corrupted, 1)).isInstanceOf(ResourceNotFoundException.class);
        UUID invalid = UUID.randomUUID();
        jdbc.update("insert into interactive_resources(id,owner_ref) values (?,'teacher')", invalid);
        jdbc.update("insert into interactive_resource_revisions(resource_id,revision,contract_version,document_json,size_bytes,sha256) values (?,1,1,'{}',2,encode(sha256(convert_to('{}','UTF8')),'hex'))", invalid);
        assertThatThrownBy(() -> service.read(invalid, 1)).isInstanceOf(ResourceNotFoundException.class);

    }

    @Test
    void stageBatchPreservesOrderRepeatedPinsAndFailsClosed() {
        var a = service.create(bytes("Batch A"));
        var b = service.create(bytes("Batch B"));
        var revised = service.revise(a.resourceId(), 1, bytes("Batch A revised"));
        service.archive(a.resourceId(), true);
        var oldPin = new InteractiveResourceService.RevisionRef(a.resourceId(), 1);
        var newPin = new InteractiveResourceService.RevisionRef(a.resourceId(), 2);
        var otherPin = new InteractiveResourceService.RevisionRef(b.resourceId(), 1);
        assertThat(service.readStageRevisions(List.of(otherPin, oldPin, newPin, oldPin)))
                .extracting(InteractiveResourceService.RevisionView::documentJson)
                .containsExactly(b.documentJson(), a.documentJson(), revised.documentJson(), a.documentJson());
        assertThat(service.readStageRevisions(List.of())).isEmpty();
        assertThatThrownBy(() -> service.readStageRevisions(List.of(oldPin,
                new InteractiveResourceService.RevisionRef(UUID.randomUUID(), 1))))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.readStageRevisions(java.util.Collections.nCopies(9, oldPin)))
                .isInstanceOf(ResourceNotFoundException.class);
        UUID foreign = UUID.randomUUID();
        jdbc.update("insert into interactive_resources(id,owner_ref) values (?,'foreign-synthetic')", foreign);
        jdbc.update("insert into interactive_resource_revisions(resource_id,revision,contract_version,document_json,size_bytes,sha256) values (?,1,1,?,?,?)",
                foreign, b.documentJson(), b.sizeBytes(), b.sha256());
        assertThatThrownBy(() -> service.readStageRevisions(List.of(otherPin,
                new InteractiveResourceService.RevisionRef(foreign, 1)))).isInstanceOf(ResourceNotFoundException.class);
        UUID corrupt = UUID.randomUUID();
        jdbc.update("insert into interactive_resources(id,owner_ref) values (?,'teacher')", corrupt);
        jdbc.update("insert into interactive_resource_revisions(resource_id,revision,contract_version,document_json,size_bytes,sha256) values (?,1,1,'{}',2,?)", corrupt, "0".repeat(64));
        assertThatThrownBy(() -> service.readStageRevisions(List.of(oldPin,
                new InteractiveResourceService.RevisionRef(corrupt, 1)))).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void concurrentRevisionCompareAndSetHasOneWinner() throws Exception {
        var first = service.create(bytes("Original"));
        var start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var a = workers.submit(() -> { start.await(); return attempt(first.resourceId(), "A"); });
            var b = workers.submit(() -> { start.await(); return attempt(first.resourceId(), "B"); });
            start.countDown();
            assertThat(java.util.List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS))).containsExactlyInAnyOrder(true, false);
        }
        assertThat(service.latest(first.resourceId()).revision()).isEqualTo(2);
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    void ownerAndRevisionCountLimitsFailClosedWithoutDiscardingHistory() {
        var first = service.create(bytes("Limites"));
        jdbc.update("""
                insert into interactive_resource_revisions(resource_id,revision,contract_version,document_json,size_bytes,sha256)
                select resource_id, n, contract_version, document_json, size_bytes, sha256
                from interactive_resource_revisions cross join generate_series(2,128) n
                where resource_id=? and revision=1
                """, first.resourceId());
        assertThatThrownBy(() -> service.revise(first.resourceId(), 128, bytes("Excedente")))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Limite de revisões");
        // This is a transaction-scoped synthetic fixture; the enclosing test rolls back.
        int count = jdbc.queryForObject("select count(*) from interactive_resources where owner_ref='teacher'", Integer.class);
        jdbc.update("insert into interactive_resources(id,owner_ref) select gen_random_uuid(),'teacher' from generate_series(1,?)",
                InteractiveResourceService.MAX_RESOURCES - count);
        assertThatThrownBy(() -> service.create(bytes("Excedente")))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Limite de recursos");
    }

    private boolean attempt(UUID id, String title) {
        try { service.revise(id, 1, bytes(title)); return true; }
        catch (IllegalStateException stale) { return false; }
    }

    @Test
    void realHttpRequiresTeacherAndCsrfAndRejectsInvalidRawJson() throws Exception {
        var anonymous = HttpClient.newHttpClient();
        assertThat(send(anonymous, "GET", "/api/library/interactive", null, null).statusCode()).isEqualTo(401);
        var teacher = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
        String csrf = csrf(teacher);
        assertThat(send(teacher, "POST", "/api/auth/login", "{\"username\":\"test-teacher\",\"password\":\"test-password\"}", csrf).statusCode()).isEqualTo(200);
        csrf = csrf(teacher);
        assertThat(JSON.readTree(send(teacher, "GET", "/api/teacher/capabilities", null, null).body()).get("interactive").asBoolean()).isTrue();
        String path = "/api/library/interactive";
        assertThat(send(teacher, "POST", path, document("Material"), null).statusCode()).isEqualTo(403);
        assertThat(send(teacher, "POST", path, document("Material").replace("\"version\":1", "\"version\":1,\"version\":1"), csrf).statusCode()).isEqualTo(400);
        assertThat(send(teacher, "POST", path, " ".repeat(65537), csrf).statusCode()).isEqualTo(400);
        var response = send(teacher, "POST", path, document("Material"), csrf);
        assertThat(response.statusCode()).isEqualTo(201);
        var duplicate = send(teacher, "POST", path, document("Material"), csrf);
        assertThat(duplicate.statusCode()).isEqualTo(200);
        assertThat(duplicate.headers().firstValue("X-Ramuvi-Resource-Reused")).contains("true");
        assertThat(JSON.readTree(duplicate.body()).get("resourceId")).isEqualTo(JSON.readTree(response.body()).get("resourceId"));

        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        String id = JSON.readTree(response.body()).get("resourceId").asText();
        assertThat(send(teacher, "GET", path + "/" + id + "/revisions/1", null, null).statusCode()).isEqualTo(200);
        assertThat(send(teacher, "GET", path + "/" + id + "/revisions/2", null, null).statusCode()).isEqualTo(404);
        assertThat(send(anonymous, "GET", path + "/" + id, null, null).statusCode()).isEqualTo(401);
    }

    @Test
    void httpUsageAndExplicitUpgradeEnforceTeacherCsrfAndStrictInput() throws Exception {
        var resource=service.create(bytes("HTTP vínculo"));
        var classroom=classrooms.save(new br.com.arenadev.classroom.Classroom("HTTP vínculo","HTTP-"+UUID.randomUUID().toString().substring(0,12)));
        var journey=journeys.create(new br.com.arenadev.journey.JourneyService.JourneyInput(classroom.getId(),"HTTP vínculo",null,java.util.List.of(
                new br.com.arenadev.journey.JourneyService.StageInput(null,"Etapa",null,null,
                    br.com.arenadev.journey.JourneyUnlockRule.IMMEDIATE,br.com.arenadev.journey.JourneyCompletionRule.MANUAL,
                    null,null,br.com.arenadev.journey.JourneyItemType.CONTENT,null))));
        var stage=journey.stages().getFirst().id();
        var teacher=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        assertThat(send(teacher,"POST","/api/auth/login","{\"username\":\"test-teacher\",\"password\":\"test-password\"}",csrf(teacher)).statusCode()).isEqualTo(200);
        String token=csrf(teacher);
        String placement="/api/journeys/"+journey.id()+"/stages/"+stage+"/interactive";
        var initial=send(teacher,"GET",placement,null,null);
        assertThat(initial.statusCode()).isEqualTo(200);
        String version=JSON.readTree(initial.body()).get("updatedAt").toString();
        String bind="{\"expectedUpdatedAt\":"+version+",\"bindings\":[{\"slot\":\"main\",\"resourceId\":\""+resource.resourceId()+"\",\"revision\":1}]}";
        assertThat(send(teacher,"PUT",placement,bind,token).statusCode()).isEqualTo(200);
        service.revise(resource.resourceId(),1,bytes("HTTP nova revisão"));
        String base="/api/library/interactive/"+resource.resourceId();
        var usage=send(teacher,"GET",base+"/usage",null,null);
        assertThat(usage.statusCode()).isEqualTo(200);
        assertThat(usage.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        var page=JSON.readTree(usage.body());
        assertThat(page.get("latestRevision").asInt()).isEqualTo(2);
        assertThat(page.get("usages").get(0).get("revision").asInt()).isEqualTo(1);
        version=page.get("usages").get(0).get("updatedAt").toString();
        String upgrade="{\"targetRevision\":2,\"targets\":[{\"journeyId\":\""+journey.id()+"\",\"stageId\":\""+stage+"\",\"slot\":\"main\",\"expectedRevision\":1,\"expectedUpdatedAt\":"+version+"}]}";
        assertThat(send(teacher,"POST",base+"/upgrade-bindings",upgrade,null).statusCode()).isEqualTo(403);
        assertThat(send(teacher,"POST",base+"/upgrade-bindings",upgrade.replace("\"targetRevision\":2","\"targetRevision\":2,\"targetRevision\":2"),token).statusCode()).isEqualTo(400);
        assertThat(send(HttpClient.newHttpClient(),"GET",base+"/usage",null,null).statusCode()).isEqualTo(401);
        var updated=send(teacher,"POST",base+"/upgrade-bindings",upgrade,token);
        assertThat(updated.statusCode()).as(updated.body()).isEqualTo(200);
        assertThat(JSON.readTree(updated.body()).get("updated").asInt()).isEqualTo(1);
        assertThat(send(teacher,"POST",base+"/upgrade-bindings",upgrade,token).statusCode()).isEqualTo(409);
    }

    @Test
    void studentSessionCannotReadTeacherInteractiveLibrary() throws Exception {
        String id = studentSession(sessions);
        String cookie = java.util.Base64.getEncoder().encodeToString(id.getBytes(StandardCharsets.UTF_8));
        try {
            var response = HttpClient.newHttpClient().send(HttpRequest.newBuilder(
                    URI.create("http://localhost:" + port + "/api/library/interactive"))
                    .header("Cookie", "SESSION=" + cookie).GET().build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(403);
        } finally { sessions.deleteById(id); }
    }

    private static <S extends org.springframework.session.Session> String studentSession(org.springframework.session.SessionRepository<S> repository) {
        S session = repository.createSession();
        var authentication = new org.springframework.security.authentication.TestingAuthenticationToken(
                "synthetic-student", null, "ROLE_STUDENT");
        var security = org.springframework.security.core.context.SecurityContextHolder.createEmptyContext();
        security.setAuthentication(authentication);
        session.setAttribute("SPRING_SECURITY_CONTEXT", security);
        repository.save(session);
        return session.getId();
    }

    private String csrf(HttpClient client) throws Exception {
        return JSON.readTree(send(client, "GET", "/api/auth/csrf", null, null).body()).get("token").asText();
    }

    private HttpResponse<String> send(HttpClient client, String method, String path, String body, String csrf) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json");
        if (csrf != null) request.header("X-XSRF-TOKEN", csrf);
        return client.send(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
}
