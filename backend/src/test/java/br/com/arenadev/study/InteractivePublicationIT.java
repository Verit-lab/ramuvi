package br.com.arenadev.study;

import br.com.arenadev.content.*;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.identity.account.VerifiedStudentStudyService;
import br.com.arenadev.journey.*;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties={"app.interactive.enabled=true","app.interactive.mode=ENABLED"})
class InteractivePublicationIT extends InteractiveDeliveryFixture {
    @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, InteractivePublicationIT.class);
    }
    @Autowired InteractiveResourceService resources;
    @Autowired JourneyInteractiveCompositionService composition;
    @Autowired VerifiedStudentStudyService verified;
    @Autowired JourneyLibraryExportService exports;
    @LocalServerPort int port;

    private byte[] doc(String title) {
        return ("{\"version\":1,\"title\":\""+title+"\",\"states\":[],\"components\":[{\"id\":\"intro\",\"kind\":\"text\",\"text\":\"Teste\"}]}").getBytes(StandardCharsets.UTF_8);
    }

    private JourneyService.JourneyView draft(Learner learner, String body) {
        UUID source = null;
        if (body != null) {
            var material = new LearningResource(classroomRepository.findById(learner.classroomId()).orElseThrow(),"Material interativo");
            material.update("Material interativo", null, body, LearningResourceFormat.MARKDOWN, LearningResourceSourceType.MANUAL, null, null);
            source = materials.save(material).getId();
        }
        return journeys.create(new JourneyService.JourneyInput(learner.classroomId(),"Jornada interativa",null,
                List.of(new JourneyService.StageInput(null,"Etapa",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source))));
    }

    private UUID first(JourneyService.JourneyView journey) { return journey.stages().getFirst().id(); }

    private void bind(JourneyService.JourneyView journey, InteractiveResourceService.RevisionView resource) {
        UUID stage = first(journey);
        var view=composition.get(journey.id(),stage);
        composition.replace(journey.id(),stage,new JourneyInteractiveCompositionService.Input(view.updatedAt(),
                List.of(new JourneyInteractiveCompositionService.Binding("main",resource.resourceId(),resource.revision()))));
    }

    @Test
    void hybridPublishedWithPinnedRevisionAndContextualStudentAccess() throws Exception {
        Learner learner=learner();
        Learner other=learner();
        var resource=resources.create(doc("Original fixado"));
        var journey=draft(learner,MARKER_BODY);
        UUID stage=first(journey);
        assertThatThrownBy(()->journeys.publish(journey.id())).isInstanceOf(IllegalStateException.class);
        bind(journey,resource);
        assertThatThrownBy(()->jdbc.update("update journeys set status='PUBLISHED' where id=?",journey.id()))
                .isInstanceOf(DataIntegrityViolationException.class);
        resources.revise(resource.resourceId(),resource.revision(),doc("Versão nova"));
        resources.archive(resource.resourceId(),true);
        assertThat(journeys.publish(journey.id()).status()).isEqualTo(JourneyStatus.PUBLISHED);
        assertThat(jdbc.queryForObject("select interactive_publication_version from journeys where id=?",Integer.class,journey.id())).isEqualTo(1);
        var detail=verified.content(journey.id(),stage,learner.identity().issuer(),learner.identity().subject());
        assertThat(detail.interactiveStatus()).isEqualTo(JourneyStudyService.InteractiveStatus.AVAILABLE);
        assertThat(detail.interactive()).hasSize(1);
        assertThat(detail.interactive().getFirst().documentJson()).contains("Original fixado").doesNotContain("Versão nova");
        assertThat(detail.body()).contains("Texto convencional.");
        assertThat(progressRows(stage)).isZero();
        var response=HttpClient.newHttpClient().send(HttpRequest.newBuilder(
                URI.create("http://localhost:"+port+"/api/learn/journeys/"+journey.id()+"/contents/"+stage))
                .header("X-Study-Token",learner.legacyToken()).GET().build(),HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("private","no-store");
        assertThat(JsonMapper.builder().build().readTree(response.body()).path("interactive").get(0).path("revision").asInt()).isEqualTo(1);
        assertThatThrownBy(()->verified.content(journey.id(),stage,other.identity().issuer(),other.identity().subject()))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->study.offlineSnapshot(journey.id(),StudyPrincipal.verifiedAccount(learner.studentId())))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(exports.saveToLibrary(journey.id(),JourneyLibraryExportService.Scope.JOURNEY).created()).isEqualTo(1);
        assertThat(exports.saveToLibrary(journey.id(),JourneyLibraryExportService.Scope.STAGES).created()).isEqualTo(1);
        assertThatThrownBy(()->jdbc.update("delete from journey_interactive_bindings where stage_id=?",stage)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(()->jdbc.update("update journey_interactive_bindings set revision=2 where stage_id=?",stage)).isInstanceOf(DataIntegrityViolationException.class);
        var another=draft(learner,null);
        assertThatThrownBy(()->jdbc.update("update journey_interactive_bindings set stage_id=? where stage_id=?",first(another),stage)).isInstanceOf(DataIntegrityViolationException.class);
        journeys.changeRelease(journey.id(),0);
        assertThatThrownBy(()->verified.content(journey.id(),stage,learner.identity().issuer(),learner.identity().subject())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->verified.complete(journey.id(),stage,learner.identity().issuer(),learner.identity().subject())).isInstanceOf(ResponseStatusException.class);
        journeys.changeRelease(journey.id(),1);
        verified.start(journey.id(),stage,learner.identity().issuer(),learner.identity().subject());
        verified.complete(journey.id(),stage,learner.identity().issuer(),learner.identity().subject());
        assertThat(completedRows(stage)).isEqualTo(1);
        classrooms.remove(learner.classroomId(),learner.studentId());
        assertThatThrownBy(()->verified.content(journey.id(),stage,learner.identity().issuer(),learner.identity().subject())).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void standalonePublicationAcknowledgementDoesNotLeakToOtherTransaction() throws Exception {
        Learner learner=learner();
        var resource=resources.create(doc("Simulador único"));
        var a=draft(learner,null);
        var b=draft(learner,null);
        bind(a,resource);
        bind(b,resource);
        assertThat(journeys.publish(a.id()).status()).isEqualTo(JourneyStatus.PUBLISHED);
        assertThat(study.content(a.id(),first(a),learner.device()).interactive()).hasSize(1);
        assertThatThrownBy(()->jdbc.update("update journeys set status='PUBLISHED' where id=?",b.id())).isInstanceOf(DataIntegrityViolationException.class);
        assertThat(journeys.get(b.id()).status()).isEqualTo(JourneyStatus.DRAFT);
        assertThatThrownBy(()->study.content(b.id(),first(b),learner.device())).isInstanceOf(ResponseStatusException.class);
        assertThat(journeys.publish(b.id()).status()).isEqualTo(JourneyStatus.PUBLISHED);
        assertThat(study.content(b.id(),first(b),learner.device()).interactive().getFirst().documentJson()).contains("Simulador único");
    }

    @Test
    void concurrentDetachAndPublicationCannotPublishAnOrphanMarker() throws Exception {
        Learner learner=learner();
        var resource=resources.create(doc("Corrida de publicação"));
        var journey=draft(learner,MARKER_BODY);
        bind(journey,resource);
        UUID stage=first(journey);
        var version=composition.get(journey.id(),stage).updatedAt();
        var start=new java.util.concurrent.CountDownLatch(1);
        try(var executor=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var publish=executor.submit(()->{
                start.await();
                try { journeys.publish(journey.id()); return true; }
                catch(IllegalStateException expected) { return false; }
            });
            var detach=executor.submit(()->{
                start.await();
                try {
                    composition.replace(journey.id(),stage,new JourneyInteractiveCompositionService.Input(version,List.of()));
                    return true;
                } catch(IllegalStateException expected) { return false; }
            });
            start.countDown();
            boolean published=publish.get(10,java.util.concurrent.TimeUnit.SECONDS);
            boolean detached=detach.get(10,java.util.concurrent.TimeUnit.SECONDS);
            assertThat(published).isNotEqualTo(detached);
            assertThat(journeys.get(journey.id()).status()).isEqualTo(published?JourneyStatus.PUBLISHED:JourneyStatus.DRAFT);
            assertThat(composition.get(journey.id(),stage).bindings()).hasSize(published?1:0);
        }
    }

    @Test
    void publishedStructureAllowsSafeAppendAndRenameButPreservesStudiedSequence() throws Exception {
        Learner learner=learner();
        var resource=resources.create(doc("Estrutura publicada"));
        var draft=draft(learner,null);
        bind(draft,resource);
        var journey=journeys.publish(draft.id());
        UUID first=first(journey);
        study.complete(journey.id(),first,learner.device());
        var existing=new JourneyService.StageInput(first.toString(),"Renomeado",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,null);
        var added=new JourneyService.StageInput(null,"Acrescentado",null,null,JourneyUnlockRule.PREVIOUS_STAGE_COMPLETED,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,null);
        var updated=journeys.update(journey.id(),new JourneyService.JourneyInput(learner.classroomId(),"Editada",null,List.of(existing,added)));
        assertThat(updated.stages()).extracting(JourneyService.StageView::title).containsExactly("Renomeado","Acrescentado");
        assertThat(composition.get(journey.id(),first).bindings()).hasSize(1);
        assertThat(completedRows(first)).isEqualTo(1);
        assertThatThrownBy(()->journeys.update(journey.id(),new JourneyService.JourneyInput(learner.classroomId(),"Não gravar",null,List.of(added,existing))))
                .isInstanceOf(IllegalStateException.class);
        assertThat(journeys.get(journey.id()).title()).isEqualTo("Editada");
        assertThat(completedRows(first)).isEqualTo(1);
    }

    @Test
    void eightLargePinnedDocumentsAreDeliveredWithoutTruncation() throws Exception {
        Learner learner=learner();
        var mapper=JsonMapper.builder().build();
        var components=new java.util.ArrayList<java.util.Map<String,Object>>();
        for(int i=0;i<31;i++) components.add(java.util.Map.of("id","text_"+i,"kind","text","text","x".repeat(2000)));
        byte[] raw=mapper.writeValueAsBytes(java.util.Map.of("version",1,"title","Limite de payload","states",List.of(),"components",components));
        assertThat(raw.length).isBetween(62000,65536);
        var resource=resources.create(raw);
        var journey=draft(learner,null);
        UUID stage=first(journey);
        var pins=java.util.stream.IntStream.range(0,8).mapToObj(i->new JourneyInteractiveCompositionService.Binding("slot_"+i,resource.resourceId(),1)).toList();
        composition.replace(journey.id(),stage,new JourneyInteractiveCompositionService.Input(composition.get(journey.id(),stage).updatedAt(),pins));
        journeys.publish(journey.id());
        var response=HttpClient.newHttpClient().send(HttpRequest.newBuilder(
                URI.create("http://localhost:"+port+"/api/learn/journeys/"+journey.id()+"/contents/"+stage))
                .header("X-Study-Token",learner.legacyToken()).GET().build(),HttpResponse.BodyHandlers.ofByteArray());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("private","no-store");
        var delivered=mapper.readTree(response.body()).path("interactive");
        assertThat(delivered.size()).isEqualTo(8);
        for(var node:delivered) assertThat(node.path("documentJson").asText()).isEqualTo(resource.documentJson());
        assertThat(response.body().length).isBetween(496000,1100000);
        System.out.println("I6B_PAYLOAD_8: raw="+raw.length+", response="+response.body().length);
    }
}
