package br.com.arenadev.journey;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.content.*;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.shared.ResourceNotFoundException;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(properties = "app.interactive.enabled=true")
class JourneyInteractiveCompositionIT {
    @DynamicPropertySource static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, JourneyInteractiveCompositionIT.class);
    }
    @Autowired JourneyService journeys;
    @Autowired ClassroomRepository classrooms;
    @Autowired LearningResourceRepository materials;
    @Autowired InteractiveResourceService resources;
    @Autowired JourneyInteractiveCompositionService composition;
    @Autowired JourneyReconstructionService reconstruction;
    @Autowired JdbcTemplate jdbc;
    @Autowired br.com.arenadev.study.JourneyStudyService study;

    private static byte[] doc(String title) {
        return ("{\"version\":1,\"title\":\"" + title + "\",\"states\":[],\"components\":[{\"id\":\"intro\",\"kind\":\"text\",\"text\":\"Teste\"}]}").getBytes(StandardCharsets.UTF_8);
    }

    private JourneyService.JourneyView draft(String body) {
        Classroom classroom = classrooms.save(new Classroom("Composição", "INT-" + UUID.randomUUID().toString().substring(0, 12)));
        UUID resource = null;
        if (body != null) {
            LearningResource material = new LearningResource(classroom, "Material");
            material.update("Material", null, body, LearningResourceFormat.MARKDOWN, LearningResourceSourceType.MANUAL, null, null);
            resource = materials.save(material).getId();
        }
        return journeys.create(new JourneyService.JourneyInput(classroom.getId(), "Composição", null,
                List.of(new JourneyService.StageInput(null, "Etapa", null, null, JourneyUnlockRule.IMMEDIATE,
                        JourneyCompletionRule.MANUAL, null, null, JourneyItemType.CONTENT, resource))));
    }

    private static UUID stage(JourneyService.JourneyView journey) { return journey.stages().getFirst().id(); }
    private JourneyInteractiveCompositionService.Binding pin(String slot, InteractiveResourceService.RevisionView resource) {
        return new JourneyInteractiveCompositionService.Binding(slot, resource.resourceId(), resource.revision());
    }
    private JourneyInteractiveCompositionService.View replace(JourneyService.JourneyView journey, List<JourneyInteractiveCompositionService.Binding> bindings) {
        var current = composition.get(journey.id(), stage(journey));
        return composition.replace(journey.id(), stage(journey), new JourneyInteractiveCompositionService.Input(current.updatedAt(), bindings));
    }

    @Test
    void contextualPreviewReturnsOnlyPinnedStageAndRejectsStudentDraftAccess() {
        var original = resources.create(doc("Preview contextual"));
        var other = resources.create(doc("Não vinculado"));
        var journey = draft(null);
        replace(journey, List.of(pin("main", original)));
        resources.revise(original.resourceId(), original.revision(), doc("Nova revisão não vinculada"));
        var preview = study.previewContent(journey.id(), stage(journey));
        assertThat(preview.interactive()).hasSize(1);
        assertThat(preview.interactive().getFirst().slot()).isEqualTo("main");
        assertThat(preview.interactive().getFirst().revision()).isEqualTo(original.revision());
        assertThat(preview.interactive().getFirst().documentJson()).contains("Preview contextual")
                .doesNotContain("Nova revisão", "Não vinculado");
        assertThatThrownBy(() -> study.content(journey.id(), stage(journey),
                br.com.arenadev.study.StudyPrincipal.verifiedAccount(UUID.randomUUID())))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        var another = draft(null);
        assertThatThrownBy(() -> study.previewContent(another.id(), stage(journey)))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThat(study.previewContent(another.id(), stage(another)).interactive()).isEmpty();
    }

    @Test
    void standalonePinsImmutableRevisionAndRequiresExplicitDetach() {
        var resource = resources.create(doc("Original"));
        var journey = draft(null);
        var original = composition.get(journey.id(), stage(journey));
        var binding = pin("main", resource);
        var saved = composition.replace(journey.id(), stage(journey), new JourneyInteractiveCompositionService.Input(original.updatedAt(), List.of(binding)));
        assertThat(saved.mode()).isEqualTo("STANDALONE");
        assertThat(saved.bindings()).containsExactly(binding);
        resources.revise(resource.resourceId(), 1, doc("Nova"));
        resources.archive(resource.resourceId(), true);
        assertThat(composition.get(journey.id(), stage(journey)).bindings()).containsExactly(binding);
        assertThat(resources.read(resource.resourceId(), 1).documentJson()).contains("Original");
        assertThat(replace(journey, List.of(binding)).bindings()).containsExactly(binding);
        assertThatThrownBy(() -> composition.replace(journey.id(), stage(journey), new JourneyInteractiveCompositionService.Input(original.updatedAt(), List.of())))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> journeys.publish(journey.id())).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> jdbc.update("update journeys set status='PUBLISHED' where id=?", journey.id()))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> reconstruction.preview(journey.id(), new JourneyService.MarkdownInput("# Novo", saved.updatedAt())))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> journeys.update(journey.id(), new JourneyService.JourneyInput(journey.classroomId(), "Alterada", null, List.of())))
                .isInstanceOf(IllegalStateException.class);
        assertThat(replace(journey, List.of()).bindings()).isEmpty();
        assertThat(journeys.get(journey.id()).status()).isEqualTo(JourneyStatus.DRAFT);
    }

    @Test
    void hybridRequiresExactSlotsAndAllowsSameRevisionInSeparatePlacements() {
        var resource = resources.create(doc("Reutilizável"));
        String body = "# Teoria\n\n```ramuvi-interactive\nfirst\n```\n\nExplicação.\n\n```ramuvi-interactive\nsecond\n```";
        var journey = draft(body);
        assertThat(composition.get(journey.id(), stage(journey)).documentSlots()).containsExactly("first","second");
        assertThatThrownBy(() -> replace(journey, List.of(pin("second",resource), pin("first",resource))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> replace(journey, List.of(pin("first",resource))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> journeys.publish(journey.id())).isInstanceOf(IllegalStateException.class);
        assertThat(replace(journey, List.of(pin("first",resource),pin("second",resource))).bindings()).hasSize(2);
        assertThatThrownBy(() -> jdbc.update("update journey_stages set resource_snapshot_body='modified' where id=?", stage(journey)))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> journeys.updateStageContent(journey.id(), stage(journey), new JourneyService.StageContentInput("Novo")))
                .isInstanceOf(IllegalStateException.class);
        assertThat(replace(journey,List.of()).bindings()).isEmpty();
        journeys.updateStageContent(journey.id(), stage(journey), new JourneyService.StageContentInput("Sem simuladores"));
        assertThat(journeys.publish(journey.id()).status()).isEqualTo(JourneyStatus.PUBLISHED);
    }

    @Test
    void atomicHybridEditPreservesSourceAndOtherStagesAndRollsBackInvalidBindings() {
        var resource=resources.create(doc("Composição atômica"));
        var journey=draft("# Original");
        var initial=composition.get(journey.id(),stage(journey));
        UUID source=jdbc.queryForObject("select learning_resource_id from journey_stages where id=?",UUID.class,stage(journey));
        String body="# Personalizado\n\n```ramuvi-interactive\nmain\n```\n";
        var invalid=new JourneyInteractiveCompositionService.Binding("main",UUID.randomUUID(),1);
        assertThatThrownBy(() -> composition.edit(journey.id(),stage(journey),
                new JourneyInteractiveCompositionService.EditInput(initial.updatedAt(),List.of(invalid),body)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(composition.get(journey.id(),stage(journey)).markdown()).isEqualTo(initial.markdown());
        var first=composition.edit(journey.id(),stage(journey),
                new JourneyInteractiveCompositionService.EditInput(initial.updatedAt(),List.of(pin("main",resource)),body));
        assertThat(first.markdown()).contains("Personalizado");
        assertThat(first.documentSlots()).containsExactly("main");
        assertThat(materials.findById(source).orElseThrow().getBody()).isEqualTo("# Original");
        assertThatThrownBy(() -> composition.edit(journey.id(),stage(journey),
                new JourneyInteractiveCompositionService.EditInput(first.updatedAt(),List.of(),"# texto\n\n```ramuvi-interactive\nmain\n```")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(composition.get(journey.id(),stage(journey)).bindings()).containsExactly(pin("main",resource));
        var second=composition.edit(journey.id(),stage(journey),
                new JourneyInteractiveCompositionService.EditInput(first.updatedAt(),List.of(pin("main",resource)),body.replace("Personalizado","Revisado")));
        assertThat(second.markdown()).contains("Revisado");
        assertThatThrownBy(() -> composition.edit(journey.id(),stage(journey),
                new JourneyInteractiveCompositionService.EditInput(first.updatedAt(),List.of(),"# Antigo")))
                .isInstanceOf(IllegalStateException.class);
        var removed=composition.edit(journey.id(),stage(journey),
                new JourneyInteractiveCompositionService.EditInput(second.updatedAt(),List.of(),"# Sem simulador"));
        assertThat(removed.bindings()).isEmpty();
        assertThat(removed.documentSlots()).isEmpty();
        assertThat(removed.markdown()).isEqualTo("# Sem simulador");
        assertThat(materials.findById(source).orElseThrow().getBody()).isEqualTo("# Original");
    }

    @Test
    void invalidForeignArchivedAndPublishedReferencesAreRejectedAtomically() {
        var resource = resources.create(doc("Ativo"));
        var journey = draft(null);
        var another = draft(null);
        assertThatThrownBy(() -> composition.get(journey.id(), stage(another))).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> replace(journey, List.of(pin("first", resource),
                new JourneyInteractiveCompositionService.Binding("bad", UUID.randomUUID(), 1))))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(composition.get(journey.id(),stage(journey)).bindings()).isEmpty();
        resources.archive(resource.resourceId(), true);
        assertThatThrownBy(() -> replace(journey,List.of(pin("first",resource)))).isInstanceOf(ResourceNotFoundException.class);
        resources.archive(resource.resourceId(), false);
        journeys.publish(another.id());
        assertThatThrownBy(() -> replace(another,List.of(pin("first",resource)))).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> jdbc.update("insert into journey_interactive_bindings(stage_id,slot,position,resource_id,revision) values (?,'first',0,?,1)", stage(another),resource.resourceId()))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private static JourneyInteractiveCompositionService.UpgradeTarget target(JourneyInteractiveCompositionService.Usage usage) {
        return new JourneyInteractiveCompositionService.UpgradeTarget(usage.journeyId(),usage.stageId(),usage.slot(),usage.revision(),usage.updatedAt());
    }

    @Test
    void reportsUpdatesWithoutCopyAndAppliesOnlyExplicitlySelectedDrafts() {
        var resource=resources.create(doc("Uso compartilhado"));
        var a=draft(null);var b=draft(null);
        replace(a,List.of(pin("main",resource)));replace(b,List.of(pin("main",resource)));
        assertThat(composition.usage(resource.resourceId(),0).usages()).hasSize(2);
        resources.revise(resource.resourceId(),1,doc("Uso atualizado"));
        var usage=composition.usage(resource.resourceId(),0);
        assertThat(usage.latestRevision()).isEqualTo(2);
        assertThat(usage.usages()).allMatch(row -> row.revision()==1);
        var chosen=usage.usages().stream().filter(row -> row.journeyId().equals(a.id())).findFirst().orElseThrow();
        assertThat(composition.upgrade(resource.resourceId(),new JourneyInteractiveCompositionService.UpgradeInput(2,List.of(target(chosen))))).isEqualTo(1);
        assertThat(composition.get(a.id(),stage(a)).bindings().getFirst().revision()).isEqualTo(2);
        assertThat(composition.get(b.id(),stage(b)).bindings().getFirst().revision()).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from interactive_resource_revisions where resource_id=?",Integer.class,resource.resourceId())).isEqualTo(2);
        assertThatThrownBy(() -> composition.upgrade(resource.resourceId(),new JourneyInteractiveCompositionService.UpgradeInput(2,List.of(target(chosen))))).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void batchUpdateIsAtomicOnStaleBindingOrLatestAndRejectsArchived() {
        var resource=resources.create(doc("Lote"));
        var a=draft(null);var b=draft(null);
        replace(a,List.of(pin("main",resource)));replace(b,List.of(pin("main",resource)));
        resources.revise(resource.resourceId(),1,doc("Lote novo"));
        var usage=composition.usage(resource.resourceId(),0);
        var targets=usage.usages().stream().map(JourneyInteractiveCompositionIT::target).toList();
        var good=targets.getFirst();var other=targets.getLast();
        var bad=new JourneyInteractiveCompositionService.UpgradeTarget(other.journeyId(),other.stageId(),"missing",1,other.expectedUpdatedAt());
        assertThatThrownBy(() -> composition.upgrade(resource.resourceId(),new JourneyInteractiveCompositionService.UpgradeInput(2,List.of(good,bad)))).isInstanceOf(IllegalStateException.class);
        assertThat(composition.usage(resource.resourceId(),0).usages()).allMatch(row -> row.revision()==1);
        resources.revise(resource.resourceId(),2,doc("Lote mais novo"));
        assertThatThrownBy(() -> composition.upgrade(resource.resourceId(),new JourneyInteractiveCompositionService.UpgradeInput(2,targets))).isInstanceOf(IllegalStateException.class);
        resources.archive(resource.resourceId(),true);
        assertThatThrownBy(() -> composition.upgrade(resource.resourceId(),new JourneyInteractiveCompositionService.UpgradeInput(3,targets))).isInstanceOf(ResourceNotFoundException.class);
        resources.archive(resource.resourceId(),false);
        assertThat(composition.upgrade(resource.resourceId(),new JourneyInteractiveCompositionService.UpgradeInput(3,targets))).isEqualTo(2);
        assertThat(composition.usage(resource.resourceId(),0).usages()).allMatch(row -> row.revision()==3);
    }

    @Test
    void bindingAndPublicationAreSerialized() throws Exception {
        var resource = resources.create(doc("Corrida"));
        var journey = draft(null);
        var initial = composition.get(journey.id(), stage(journey));
        var start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var bind = workers.submit(() -> {
                start.await();
                try {
                    composition.replace(journey.id(),stage(journey),new JourneyInteractiveCompositionService.Input(initial.updatedAt(), List.of(pin("main",resource))));
                    return true;
                } catch (IllegalStateException expected) { return false; }
            });
            var publish = workers.submit(() -> {
                start.await();
                try { journeys.publish(journey.id()); return true; }
                catch (IllegalStateException expected) { return false; }
            });
            start.countDown();
            boolean bindingWon = bind.get(15,TimeUnit.SECONDS);
            boolean published = publish.get(15,TimeUnit.SECONDS);
            assertThat(bindingWon).isNotEqualTo(published);
            assertThat(composition.get(journey.id(),stage(journey)).bindings()).hasSize(bindingWon ? 1 : 0);
            assertThat(journeys.get(journey.id()).status()).isEqualTo(published ? JourneyStatus.PUBLISHED : JourneyStatus.DRAFT);
        }
    }

    private JourneyService.StageInput existing(JourneyService.StageView stage, String title) {
        return new JourneyService.StageInput(stage.id().toString(), title, stage.description(), stage.activityId(),
                stage.unlockRule(), stage.completionRule(), stage.sectionId()==null?null:stage.sectionId().toString(),
                stage.sectionTitle(), stage.itemType(), stage.learningResourceId());
    }

    @Test
    void normalStructureSaveAndReorderPreserveDraftBindingsAndSnapshot() {
        var original=resources.create(doc("Original"));
        var journey=draft("# Teoria");
        UUID id=stage(journey);
        var initial=composition.get(journey.id(),id);
        String markdown="# Teoria local\n\n```ramuvi-interactive\nmain\n```";
        var binding=pin("main",original);
        composition.edit(journey.id(),id,new JourneyInteractiveCompositionService.EditInput(initial.updatedAt(),List.of(binding),markdown));
        var before=journeys.get(journey.id()).stages().getFirst();
        var added=new JourneyService.StageInput(null,"Novo conteúdo",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,null);
        var changed=journeys.update(journey.id(),new JourneyService.JourneyInput(journey.classroomId(),"Renomeada",null,List.of(added,existing(before,"Etapa renomeada"))));
        assertThat(changed.stages()).extracting(JourneyService.StageView::title).containsExactly("Novo conteúdo","Etapa renomeada");
        assertThat(changed.stages().getLast().id()).isEqualTo(id);
        assertThat(composition.get(journey.id(),id).bindings()).containsExactly(binding);
        assertThat(composition.get(journey.id(),id).markdown()).isEqualTo(markdown);
        var bad=new JourneyService.StageInput(id.toString(),"Troca",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,null);
        assertThatThrownBy(()->journeys.update(journey.id(),new JourneyService.JourneyInput(journey.classroomId(),"Não gravar",null,List.of(bad))))
                .isInstanceOf(IllegalStateException.class);
        assertThat(journeys.get(journey.id()).title()).isEqualTo("Renomeada");
        assertThat(composition.get(journey.id(),id).bindings()).containsExactly(binding);
    }

    @Test
    void stageLocalEditorNeverMutatesSharedSourceAndExplicitRefreshRequiresConsent() {
        var journey=draft("# Original");
        UUID id=stage(journey);
        UUID source=journey.stages().getFirst().learningResourceId();
        var other=journeys.create(new JourneyService.JourneyInput(journey.classroomId(),"Outra Jornada",null,
                List.of(new JourneyService.StageInput(null,"Outro",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source))));
        var before=journeys.stageContent(journey.id(),id);
        journeys.updateStageContent(journey.id(),id,new JourneyService.StageContentInput("# Local",before.updatedAt()));
        var after=journeys.stageContent(journey.id(),id);
        assertThat(after.body()).isEqualTo("# Local");
        assertThat(after.differsFromCurrentSource()).isTrue();
        assertThat(materials.findById(source).orElseThrow().getBody()).isEqualTo("# Original");
        assertThat(journeys.stageContent(other.id(),stage(other)).body()).isEqualTo("# Original");
        assertThat(journeys.get(journey.id()).stages().getFirst().resourceSnapshotRevision()).isEqualTo(1);
        assertThatThrownBy(()->journeys.updateStageContent(journey.id(),id,new JourneyService.StageContentInput("# Obsoleto",before.updatedAt())))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(()->journeys.refreshStageResource(journey.id(),id)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(()->journeys.refreshStageResource(journey.id(),id,new JourneyService.RefreshInput(99,true))).isInstanceOf(IllegalStateException.class);
        journeys.refreshStageResource(journey.id(),id,new JourneyService.RefreshInput(1,true));
        assertThat(journeys.stageContent(journey.id(),id).body()).isEqualTo("# Original");
        assertThat(journeys.stageContent(journey.id(),id).differsFromCurrentSource()).isFalse();
    }

    @Test
    void consolidatedEditorCanCustomizeTwoStagesWithSameSourceIndependently() {
        var seed=draft("# Original");
        UUID source=seed.stages().getFirst().learningResourceId();
        var journey=journeys.create(new JourneyService.JourneyInput(seed.classroomId(),"Jornada",null,List.of(
                new JourneyService.StageInput(null,"Primeira",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source),
                new JourneyService.StageInput(null,"Segunda",null,null,JourneyUnlockRule.IMMEDIATE,JourneyCompletionRule.MANUAL,null,null,JourneyItemType.CONTENT,source))));
        var initial=journeys.markdown(journey.id());
        journeys.updateMarkdown(journey.id(),new JourneyService.MarkdownInput("# Jornada\n\n## Jornada principal\n\n### Primeira\n\nTexto um\n\n### Segunda\n\nTexto dois",initial.updatedAt()));
        assertThat(journeys.stageContent(journey.id(),journey.stages().getFirst().id()).body()).isEqualTo("Texto um");
        assertThat(journeys.stageContent(journey.id(),journey.stages().getLast().id()).body()).isEqualTo("Texto dois");
        assertThat(materials.findById(source).orElseThrow().getBody()).isEqualTo("# Original");
        assertThat(journeys.markdown(journey.id()).markdown()).contains("Texto um","Texto dois").doesNotContain("# Original");
    }
}
