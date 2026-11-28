package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.content.*;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.content.media.ContentAssetService;
import br.com.arenadev.journey.*;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.student-identity.offline-download-enabled=true",
        "app.student-identity.classroom-join-links-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.interactive.enabled=true", "app.interactive.mode=ENABLED",
        "app.teacher.username="+OidcHttpSupport.TEACHER_USER,
        "app.teacher.password="+OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class SelectiveOfflineHttpIT extends OidcHttpSupport {
    @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SelectiveOfflineHttpIT.class);
    }
    @LocalServerPort int port;
    @Override int port(){ return port; }
    @Autowired ClassroomService classrooms;
    @Autowired ClassroomRepository classroomRepository;
    @Autowired LearningResourceRepository materials;
    @Autowired InteractiveResourceService simulations;
    @Autowired JourneyInteractiveCompositionService composition;
    @Autowired JourneyService journeys;
    @Autowired ContentAssetService assets;
    @Autowired JdbcTemplate jdbc;

    private final JsonMapper mapper=JsonMapper.builder().build();

    private UUID room() {
        var room=classrooms.create("Offline "+UUID.randomUUID(), "OFF"+UUID.randomUUID().toString().substring(0,8));
        classrooms.update(room.id(),room.name(),room.code(),true,room.themeColor(),room.themeIcon(),true);
        return room.id();
    }

    private Browser join(UUID room) throws Exception {
        var student=student("google",UUID.randomUUID().toString(), UUID.randomUUID()+"@school.example",true,"Aluno offline");
        var response=accept(student,issueLink(teacher(),room,7,false));
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(field(response.body(),"status")).isEqualTo("JOINED_NEW_STUDENT");
        return student;
    }

    private JourneyService.StageInput stage(UUID room,String title,String body,String chapter) {
        UUID resource=null;
        if(body!=null){
            var material=new LearningResource(classroomRepository.findById(room).orElseThrow(),title);
            material.update(title,null,body,LearningResourceFormat.MARKDOWN,LearningResourceSourceType.MANUAL,null,null);
            resource=materials.save(material).getId();
        }
        return new JourneyService.StageInput(null,title,null,null,JourneyUnlockRule.IMMEDIATE,
                JourneyCompletionRule.MANUAL,null,chapter,JourneyItemType.CONTENT,resource);
    }

    private String path(UUID journey){return "/api/student-account/study/offline/journeys/"+journey;}
    private String replay(String path,UUID stage){return path+"/v3/contents/"+stage+"/complete";}
    private String command(String revision){return "{\"revision\":\""+revision+"\"}";}
    private int completed(UUID stage){
        return jdbc.queryForObject("select count(*) from journey_stage_progress where journey_stage_id=? and completed_at is not null",Integer.class,stage);
    }

    @Test
    void legacyConventionalPackageRemainsAvailableAndOrphanMarkersNeverBecomeCompletable() throws Exception {
        UUID room=room();
        var owner=join(room);
        var draft=journeys.create(new JourneyService.JourneyInput(room,"Convencional",null,List.of(
                stage(room,"Primeira","# Texto","Capítulo"),
                stage(room,"Segunda","# Segundo","Capítulo")
        ),false,true));
        journeys.publish(draft.id());
        journeys.changeRelease(draft.id(),1);
        String base=path(draft.id());
        var legacy=get(owner,base);
        assertThat(legacy.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(legacy.body()).path("schemaVersion").asInt()).isEqualTo(2);
        var modern=mapper.readTree(get(owner,base+"/v3").body());
        var first=draft.stages().getFirst().id();
        var second=draft.stages().get(1).id();
        var old=modern.path("contents").get(0).path("revision").asText();
        var oldSecond=modern.path("contents").get(1).path("revision").asText();
        // Model previously persisted invalid legacy data (not a supported edit operation).
        jdbc.update("update journey_stages set resource_snapshot_body=? where id=?",
                "# Texto\n\n```ramuvi-interactive\nmain\n```",first);
        jdbc.update("update journey_stages set resource_snapshot_body=? where id=?",
                "# Segundo\n\n```ramuvi-interactive\nconstructor\n```",second);
        assertThat(get(owner,base).statusCode()).isEqualTo(403);
        var current=mapper.readTree(get(owner,base+"/v3").body());
        assertThat(current.path("contents").get(0).path("availability").asText()).isEqualTo("PARTIAL");
        assertThat(current.path("contents").get(1).path("availability").asText()).isEqualTo("ONLINE_ONLY");
        assertThat(current.path("contents").get(1).path("body").isNull()).isTrue();
        assertThat(post(owner,replay(base,first),command(old)).statusCode()).isEqualTo(409);
        assertThat(post(owner,replay(base,second),command(oldSecond)).statusCode()).isEqualTo(409);
        assertThat(completed(first)).isZero(); assertThat(completed(second)).isZero();
    }

    @Test
    void mixedManifestAndReplayAreContextualRevisionBoundAndFailClosed() throws Exception {
        UUID room=room();
        var owner=join(room);
        var peer=join(room);
        var stranger=student("google",UUID.randomUUID().toString(),UUID.randomUUID()+"@school.example",true,"Externo");
        var teacher=teacher();
        var released=assets.store(ContentAssetService.TEACHER_OWNER,("released-"+UUID.randomUUID()).getBytes(),"image/png",2,2);
        var hidden=assets.store(ContentAssetService.TEACHER_OWNER,("hidden-"+UUID.randomUUID()).getBytes(),"image/png",2,2);
        String marker="\n\n```ramuvi-interactive\nmain\n```";
        var draft=journeys.create(new JourneyService.JourneyInput(room,"Jornada mista",null,List.of(
                stage(room,"Convencional","# Texto\n\nOriginal", "Liberado"),
                stage(room,"Híbrida","# Teoria\n\n![Figura]("+released.reference()+")"+marker,"Liberado"),
                stage(room,"Simulador",null,"Liberado"),
                stage(room,"Somente marcadores",marker,"Liberado"),
                stage(room,"Bloqueada","SEGREDO_BLOQUEADO\n\n![Oculta]("+hidden.reference()+")","Bloqueado")
        ),false,true));
        var pin=simulations.create("""
                {"version":1,"title":"PIN_SECRETO","states":[],"components":[{"id":"text","kind":"text","text":"JSON_NUNCA_OFFLINE"}]}
                """.getBytes(StandardCharsets.UTF_8));
        for(int i: List.of(1,2,3)) {
            var id=draft.stages().get(i).id();
            var current=composition.get(draft.id(),id);
            composition.replace(draft.id(),id,new JourneyInteractiveCompositionService.Input(current.updatedAt(),
                    List.of(new JourneyInteractiveCompositionService.Binding("main",pin.resourceId(),pin.revision()))));
        }
        journeys.publish(draft.id());
        journeys.changeRelease(draft.id(),1);
        UUID first=draft.stages().getFirst().id(), hybrid=draft.stages().get(1).id(), stand=draft.stages().get(2).id();
        String base=path(draft.id());
        assertThat(get(owner,base).statusCode()).isEqualTo(403); // v2 must never misread a mixed package
        assertThat(get(new Browser(client(),null),base+"/v3").statusCode()).isEqualTo(401);
        assertThat(get(teacher,base+"/v3").statusCode()).isEqualTo(403);
        assertThat(get(stranger,base+"/v3").statusCode()).isEqualTo(404);
        var response=get(owner,base+"/v3");
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("private","no-store");
        assertThat(response.body()).doesNotContain("PIN_SECRETO","JSON_NUNCA_OFFLINE","documentJson",pin.resourceId().toString(),"SEGREDO_BLOQUEADO",hidden.id().toString());
        var snapshot=mapper.readTree(response.body());
        assertThat(snapshot.path("schemaVersion").asInt()).isEqualTo(3);
        var contents=snapshot.path("contents");
        assertThat(contents.size()).isEqualTo(4);
        assertThat(contents.get(0).path("availability").asText()).isEqualTo("FULL");
        assertThat(contents.get(1).path("availability").asText()).isEqualTo("PARTIAL");
        assertThat(contents.get(1).path("body").asText()).contains("Teoria",released.reference());
        assertThat(contents.get(2).path("availability").asText()).isEqualTo("ONLINE_ONLY");
        assertThat(contents.get(3).path("availability").asText()).isEqualTo("ONLINE_ONLY");
        assertThat(contents.get(1).path("completionAllowed").asBoolean()).isFalse();
        assertThat(contents.get(2).path("body").isNull()).isTrue();
        assertThat(snapshot.path("assets").size()).isEqualTo(1);
        assertThat(snapshot.path("assets").get(0).path("assetId").asText()).isEqualTo(released.id().toString());
        String old=contents.get(0).path("revision").asText();
        assertThat(old).matches("[0-9a-f]{64}");
        assertThat(post(peer,replay(base,first),command(old)).statusCode()).isEqualTo(409);
        assertThat(post(owner,replay(base,hybrid),command(old)).statusCode()).isEqualTo(409);
        assertThat(post(owner,replay(base,stand),command(old)).statusCode()).isEqualTo(409);
        assertThat(post(owner,replay(base,first),"{}").statusCode()).isEqualTo(400);
        assertThat(send(owner.client(),"POST",replay(base,first),command(old),null).statusCode()).isEqualTo(403);
        assertThat(completed(first)).isZero();
        journeys.updateStageContent(draft.id(),first,new JourneyService.StageContentInput("# Texto\n\nRevisado"));
        assertThat(post(owner,replay(base,first),command(old)).statusCode()).isEqualTo(409);
        var latest=mapper.readTree(get(owner,base+"/v3").body());
        String revision=latest.path("contents").get(0).path("revision").asText();
        assertThat(revision).isNotEqualTo(old);
        journeys.changeRelease(draft.id(),0);
        assertThat(post(owner,replay(base,first),command(revision)).statusCode()).isEqualTo(409);
        journeys.changeRelease(draft.id(),1);
        assertThat(completed(first)).isZero();
        // Two devices can replay the same valid revision without duplicate progress.
        var start=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)){
            var a=executor.submit(()->{start.await();return post(owner,replay(base,first),command(revision)).statusCode();});
            var b=executor.submit(()->{start.await();return post(owner,replay(base,first),command(revision)).statusCode();});
            start.countDown();
            assertThat(a.get()).isEqualTo(200); assertThat(b.get()).isEqualTo(200);
        }
        assertThat(completed(first)).isEqualTo(1);
        assertThat(completed(hybrid)).isZero(); assertThat(completed(stand)).isZero();
        journeys.update(draft.id(),new JourneyService.JourneyInput(room,"Jornada mista",null,null,null,false));
        assertThat(get(owner,base+"/v3").statusCode()).isEqualTo(403);
        assertThat(post(owner,replay(base,first),command(revision)).statusCode()).isEqualTo(403);
        UUID studentId=UUID.fromString(field(get(owner,"/api/student-account/session").body(),"studentId"));
        classrooms.remove(room,studentId);
        assertThat(post(owner,replay(base,first),command(revision)).statusCode()).isEqualTo(404);
    }
}
