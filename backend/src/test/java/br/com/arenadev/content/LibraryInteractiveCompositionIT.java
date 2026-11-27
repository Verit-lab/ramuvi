package br.com.arenadev.content;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.content.interactive.*;
import br.com.arenadev.content.ingestion.*;
import br.com.arenadev.content.share.*;
import br.com.arenadev.journey.*;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties={"app.interactive.enabled=true","app.interactive.mode=ENABLED",
                "app.teacher.username=composition-test","app.teacher.password=composition-test-password"})
class LibraryInteractiveCompositionIT {
    @DynamicPropertySource static void database(DynamicPropertyRegistry registry){
        SharedPostgres.register(registry,LibraryInteractiveCompositionIT.class);
    }
    @Autowired LearningResourceService library;
    @Autowired LibraryInteractiveCompositionService composition;
    @Autowired InteractiveResourceService simulations;
    @Autowired ClassroomRepository classrooms;
    @Autowired JourneyService journeys;
    @Autowired JourneyInteractiveCompositionService stageComposition;
    @Autowired ContentIngestionService ingestion;
    @Autowired JourneyDraftMaterializationService materialization;
    @Autowired LibraryShareService shares;
    @Autowired JdbcTemplate jdbc;
    @Autowired JourneyLibraryExportService exports;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private byte[] document(String title){
        return ("{\"version\":1,\"title\":\""+title+"\",\"states\":[],\"components\":[{\"id\":\"intro\",\"kind\":\"text\",\"text\":\"Teste\"}]}").getBytes(StandardCharsets.UTF_8);
    }
    private LearningResourceService.LibraryResourceInput material(String body){
        return new LearningResourceService.LibraryResourceInput("Material "+UUID.randomUUID(),null,body,
                LearningResourceFormat.MARKDOWN,LearningResourceSourceType.MANUAL,null,null,null,List.of(),null,true);
    }
    private static final String BODY="# Teoria\n\n```ramuvi-interactive\nfirst\n```\n\n## Segundo\n\n```ramuvi-interactive\nsecond\n```";

    @Test void materialCompositionAndTwoIndependentJourneysPreserveExactReferences(){
        var original=simulations.create(document("Original"));
        var source=library.createLibrary(material("# Teoria"));
        var pins=List.of(new LibraryInteractiveCompositionService.Binding("first",original.resourceId(),1),
                new LibraryInteractiveCompositionService.Binding("second",original.resourceId(),1));
        var saved=composition.edit(source.id(),new LibraryInteractiveCompositionService.Input(1,BODY,pins));
        assertThat(saved.revision()).isEqualTo(2);
        assertThat(saved.bindings()).containsExactlyElementsOf(pins);
        assertThat(composition.edit(source.id(),new LibraryInteractiveCompositionService.Input(2,BODY,pins)).revision()).isEqualTo(2);
        assertThatThrownBy(()->composition.edit(source.id(),new LibraryInteractiveCompositionService.Input(1,BODY,pins))).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(()->composition.edit(source.id(),new LibraryInteractiveCompositionService.Input(2,BODY,List.of(pins.getFirst())))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->jdbc.update("update learning_resources set body='lost' where id=?",source.id())).isInstanceOf(DataIntegrityViolationException.class);
        var link=shares.create(source.id(),LibraryShareService.Permission.VIEW,7,null);
        assertThat(shares.preview(link.token(),null).interactive()).hasSize(2);
        var room=classrooms.save(new Classroom("Híbrida","I6D-"+UUID.randomUUID().toString().substring(0,8)));
        var input=new JourneyService.JourneyInput(room.getId(),"Jornada",null,List.of(
                new JourneyService.StageInput(null,"Integral",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source.id())));
        var one=journeys.create(input);
        var preview=ingestion.preview(new ContentIngestionService.PreviewRequest(room.getId(),ContentIngestionSource.LIBRARY,null,null,null,null,null,null,source.id(),ContentIngestionService.LibraryOrganization.WHOLE));
        assertThat(preview.sections()).hasSize(1);
        assertThat(preview.sections().getFirst().items()).hasSize(1);
        var two=materialization.materialize(new JourneyDraftMaterializationService.MaterializeRequest(room.getId(),preview));
        UUID a=one.stages().getFirst().id(), b=two.stages().getFirst().id();
        assertThat(stageComposition.get(one.id(),a).bindings()).hasSize(2);
        assertThat(stageComposition.get(two.id(),b).bindings()).isEqualTo(stageComposition.get(one.id(),a).bindings());
        assertThat(jdbc.queryForObject("select count(*) from interactive_resource_revisions where resource_id=?",Integer.class,original.resourceId())).isEqualTo(1);
        simulations.revise(original.resourceId(),1,document("Nova"));
        var next=List.of(new LibraryInteractiveCompositionService.Binding("first",original.resourceId(),2),pins.getLast());
        assertThat(composition.edit(source.id(),new LibraryInteractiveCompositionService.Input(2,BODY,next)).revision()).isEqualTo(3);
        assertThat(stageComposition.get(one.id(),a).bindings()).allSatisfy(pin->assertThat(pin.revision()).isEqualTo(1));
        assertThat(stageComposition.get(two.id(),b).bindings()).allSatisfy(pin->assertThat(pin.revision()).isEqualTo(1));
        assertThatThrownBy(()->journeys.refreshStageResource(one.id(),a,new JourneyService.RefreshInput(3,true))).isInstanceOf(IllegalStateException.class);
        assertThat(journeys.publish(one.id()).status()).isEqualTo(JourneyStatus.PUBLISHED);
        assertThatThrownBy(()->journeys.update(one.id(),new JourneyService.JourneyInput(room.getId(),"Jornada",null,List.of(
                new JourneyService.StageInput(a.toString(),"Integral",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source.id()),
                new JourneyService.StageInput(null,"Novo",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source.id()))))).isInstanceOf(IllegalStateException.class);
        assertThat(journeys.get(one.id()).stages()).hasSize(1);
        var exported=exports.saveToLibrary(one.id(),JourneyLibraryExportService.Scope.JOURNEY);
        assertThat(exported.created()).isEqualTo(1);
        assertThat(composition.get(exported.createdIds().getFirst()).bindings()).extracting(LibraryInteractiveCompositionService.Binding::revision).containsExactly(1,1);
        assertThat(exports.saveToLibrary(one.id(),JourneyLibraryExportService.Scope.JOURNEY).alreadyInLibrary()).isEqualTo(1);
        var structured=ingestion.preview(new ContentIngestionService.PreviewRequest(room.getId(),ContentIngestionSource.LIBRARY,null,null,null,null,null,null,source.id(),ContentIngestionService.LibraryOrganization.STRUCTURED));
        var partition=materialization.materialize(new JourneyDraftMaterializationService.MaterializeRequest(room.getId(),structured));
        assertThat(partition.stages()).hasSizeGreaterThan(1);
        assertThat(partition.stages().stream().flatMap(stage->stageComposition.get(partition.id(),stage.id()).bindings().stream()).map(JourneyInteractiveCompositionService.Binding::revision).toList()).containsExactly(2,1);
        simulations.archive(original.resourceId(),true);
        var three=journeys.create(input);
        assertThat(stageComposition.get(three.id(),three.stages().getFirst().id()).bindings()).extracting(JourneyInteractiveCompositionService.Binding::revision).containsExactly(2,1);
    }

    @Test void independentStagesWithCollidingSlotsExportAndImportWithoutLosingReferences(){
        var a=simulations.create(document("A"));
        var b=simulations.create(document("B"));
        var room=classrooms.save(new Classroom("Colisões","I6D-"+UUID.randomUUID().toString().substring(0,8)));
        var journey=journeys.create(new JourneyService.JourneyInput(room.getId(),"Dois simuladores",null,List.of(
                new JourneyService.StageInput(null,"Primeiro",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,null),
                new JourneyService.StageInput(null,"Segundo",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,null))));
        var stageA=journey.stages().getFirst().id();
        var stageB=journey.stages().getLast().id();
        stageComposition.replace(journey.id(),stageA,new JourneyInteractiveCompositionService.Input(stageComposition.get(journey.id(),stageA).updatedAt(),List.of(new JourneyInteractiveCompositionService.Binding("main",a.resourceId(),1))));
        stageComposition.replace(journey.id(),stageB,new JourneyInteractiveCompositionService.Input(stageComposition.get(journey.id(),stageB).updatedAt(),List.of(new JourneyInteractiveCompositionService.Binding("main",b.resourceId(),1))));
        UUID material=exports.saveToLibrary(journey.id(),JourneyLibraryExportService.Scope.JOURNEY).createdIds().getFirst();
        assertThat(composition.get(material).bindings()).extracting(LibraryInteractiveCompositionService.Binding::slot).containsExactly("sim_1","sim_2");
        assertThat(composition.get(material).bindings()).extracting(LibraryInteractiveCompositionService.Binding::resourceId).containsExactly(a.resourceId(),b.resourceId());
        assertThat(exports.saveToLibrary(journey.id(),JourneyLibraryExportService.Scope.STAGES).created()).isEqualTo(2);
        var preview=ingestion.preview(new ContentIngestionService.PreviewRequest(room.getId(),ContentIngestionSource.LIBRARY,null,null,null,null,null,null,material,ContentIngestionService.LibraryOrganization.STRUCTURED));
        var imported=materialization.materialize(new JourneyDraftMaterializationService.MaterializeRequest(room.getId(),preview));
        assertThat(imported.stages()).hasSize(2);
        assertThat(imported.stages().stream().flatMap(stage->stageComposition.get(imported.id(),stage.id()).bindings().stream()).map(JourneyInteractiveCompositionService.Binding::resourceId).toList()).containsExactly(a.resourceId(),b.resourceId());
    }

    @Test void protectedHttpContractRejectsAnonymousMissingCsrfAndDuplicateFields() throws Exception {
        var source=library.createLibrary(material("# Teoria"));
        var simulation=simulations.create(document("HTTP"));
        String path="/api/library/resources/"+source.id()+"/interactive";
        var json=tools.jackson.databind.json.JsonMapper.builder().build();
        String request=json.writeValueAsString(new LibraryInteractiveCompositionService.Input(1,
                "# Teoria\n\n```ramuvi-interactive\nfirst\n```",
                List.of(new LibraryInteractiveCompositionService.Binding("first",simulation.resourceId(),1))));
        var anonymous=java.net.http.HttpClient.newHttpClient();
        assertThat(http(anonymous,"GET",path,null,null).statusCode()).isEqualTo(401);
        var cookies=new java.net.CookieManager(null,java.net.CookiePolicy.ACCEPT_ALL);
        var teacher=java.net.http.HttpClient.newBuilder().cookieHandler(cookies).build();
        String csrf=json.readTree(http(teacher,"GET","/api/auth/csrf",null,null).body()).path("token").asText();
        assertThat(http(teacher,"POST","/api/auth/login","{\"username\":\"composition-test\",\"password\":\"composition-test-password\"}",csrf).statusCode()).isEqualTo(200);
        csrf=json.readTree(http(teacher,"GET","/api/auth/csrf",null,null).body()).path("token").asText();
        assertThat(http(teacher,"PUT",path,request,null).statusCode()).isEqualTo(403);
        assertThat(http(teacher,"PUT",path,request.replaceFirst("\\{","{\"expectedRevision\":99,"),csrf).statusCode()).isEqualTo(400);
        var saved=http(teacher,"PUT",path,request,csrf);
        assertThat(saved.statusCode()).isEqualTo(200);
        assertThat(saved.headers().firstValue("Cache-Control").orElse("")).contains("private","no-store");
        assertThat(json.readTree(saved.body()).path("revision").asInt()).isEqualTo(2);
        assertThat(http(teacher,"PUT",path,request,csrf).statusCode()).isEqualTo(409);
    }

    private java.net.http.HttpResponse<String> http(java.net.http.HttpClient client,String method,String path,String body,String csrf) throws Exception {
        var req=java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:"+port+path))
                .header("Content-Type","application/json");
        if(csrf!=null) req.header("X-XSRF-TOKEN",csrf);
        return client.send(req.method(method,body==null?java.net.http.HttpRequest.BodyPublishers.noBody():
                java.net.http.HttpRequest.BodyPublishers.ofString(body)).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
    }
}
