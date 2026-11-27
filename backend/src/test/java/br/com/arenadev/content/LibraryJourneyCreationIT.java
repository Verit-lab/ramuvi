package br.com.arenadev.content;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.content.ingestion.ContentIngestionService;
import br.com.arenadev.content.ingestion.ContentIngestionSource;
import br.com.arenadev.content.ingestion.DraftItemType;
import br.com.arenadev.content.ingestion.JourneyDraftMaterializationService;
import br.com.arenadev.content.media.ContentAssetService;
import br.com.arenadev.journey.JourneyRepository;
import br.com.arenadev.journey.JourneyService;
import br.com.arenadev.journey.JourneyStatus;
import br.com.arenadev.shared.ResourceNotFoundException;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * v0.13.1 I4–I6: Library → new Journey, end to end on PostgreSQL. The material is reused, never
 * moved; WHOLE stages snapshot the material itself; STRUCTURED stages are canonical classroom
 * copies that keep origin, revision, media and protection; a later Library edit never changes
 * the Journey silently.
 */
@SpringBootTest
class LibraryJourneyCreationIT {
    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, LibraryJourneyCreationIT.class);
    }

    @Autowired private ContentIngestionService ingestion;
    @Autowired private JourneyDraftMaterializationService materialization;
    @Autowired private LearningResourceService library;
    @Autowired private LearningResourceUsageService usage;
    @Autowired private LearningResourceRepository resources;
    @Autowired private JourneyRepository journeys;
    @Autowired private JourneyService journeyService;
    @Autowired private ClassroomRepository classrooms;
    @Autowired private ContentAssetService assets;
    @Autowired private org.springframework.transaction.PlatformTransactionManager transactions;

    private br.com.arenadev.journey.JourneyStage firstStage(UUID journeyId) {
        return new org.springframework.transaction.support.TransactionTemplate(transactions)
                .execute(status -> {
                    var stage = journeys.findById(journeyId).orElseThrow().getStages().getFirst();
                    stage.getResourceSnapshotBody();
                    return stage;
                });
    }

    private Classroom classroom;
    private Classroom otherClassroom;

    @BeforeEach
    void clean() {
        journeys.deleteAll();
        resources.deleteAll();
        classrooms.deleteAll();
        classroom = classrooms.save(new Classroom("Git — Turma A", "GIT-A"));
        otherClassroom = classrooms.save(new Classroom("Git — Turma B", "GIT-B"));
    }

    private UUID png() throws Exception {
        BufferedImage image = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, 0xff0000);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return assets.store(ContentAssetService.TEACHER_OWNER, out.toByteArray(), "image/png", 2, 2).id();
    }

    private LearningResourceService.ResourceView material(String body) {
        var created = library.createLibrary(new LearningResourceService.LibraryResourceInput(
                "Git e GitHub", "Material de referência", body, LearningResourceFormat.MARKDOWN,
                LearningResourceSourceType.MARKDOWN, null, null, "Versionamento", List.of("git"), "pt-BR", true));
        return created;
    }

    private String richBody(UUID asset) {
        return """
                # Git e GitHub

                Introdução.

                ## Fundamentos

                ### O que é Git

                ![Fluxo do Git](ramuvi-asset:%s "Legenda")

                ```mermaid
                graph TD
                A-->B
                ```

                ### Repositórios

                | comando | uso |
                |---|---|
                | init | cria |

                ## Prática

                ### Primeiro commit

                ```bash
                git commit -m "primeiro"
                ```
                """.formatted(asset);
    }

    private ContentIngestionService.DraftView preview(UUID resourceId, ContentIngestionService.LibraryOrganization organization) {
        return ingestion.preview(new ContentIngestionService.PreviewRequest(classroom.getId(), ContentIngestionSource.LIBRARY,
                null, null, null, null, null, null, resourceId, organization));
    }

    private JourneyService.JourneyView materialize(UUID classroomId, ContentIngestionService.DraftView draft) {
        return materialization.materialize(new JourneyDraftMaterializationService.MaterializeRequest(classroomId, draft));
    }

    @Test
    void wholeModeCreatesADraftLinkedToTheMaterialSnapshotIgnoringClientBody() throws Exception {
        var material = material(richBody(png()));
        var draft = preview(material.id(), ContentIngestionService.LibraryOrganization.WHOLE);
        // A tampered body in the submitted draft is ignored: the snapshot comes from the backend.
        var item = draft.sections().getFirst().items().getFirst();
        var tampered = new ContentIngestionService.DraftView(draft.title(), draft.description(), draft.source(), draft.sourceLabel(),
                List.of(new ContentIngestionService.DraftSection("Material", null, List.of(new ContentIngestionService.DraftItem(
                        item.title(), item.description(), item.type(), "corpo forjado", null, item.libraryResourceId())))),
                draft.structureAnalysis(), draft.origin());

        var view = materialize(classroom.getId(), tampered);

        assertThat(view.status()).isEqualTo(JourneyStatus.DRAFT);
        assertThat(view.stages()).singleElement().satisfies(stage -> {
            assertThat(stage.learningResourceId()).isEqualTo(material.id());
            assertThat(stage.resourceSnapshotRevision()).isEqualTo(material.revision());
        });
        var stage = firstStage(view.id());
        assertThat(stage.getResourceSnapshotBody()).isEqualTo(material.body()).doesNotContain("corpo forjado");
        // Reuse, not move: the material stays in the Library, unchanged.
        var original = resources.findById(material.id()).orElseThrow();
        assertThat(original.isLibraryVisible()).isTrue();
        assertThat(original.getRevision()).isEqualTo(material.revision());
        assertThat(usage.usage(material.id()).journeys()).singleElement()
                .satisfies(row -> assertThat(row.kind()).isEqualTo(LearningResourceUsageService.UsageKind.LINKED));
    }

    @Test
    void structuredModeCreatesCanonicalCopiesThatKeepOriginMediaAndProtection() throws Exception {
        UUID asset = png();
        var material = material(richBody(asset));
        var draft = preview(material.id(), ContentIngestionService.LibraryOrganization.STRUCTURED);
        assertThat(draft.sections()).extracting(ContentIngestionService.DraftSection::title)
                .containsExactly("Apresentação", "Fundamentos", "Prática");

        var view = materialize(classroom.getId(), draft);

        assertThat(view.status()).isEqualTo(JourneyStatus.DRAFT);
        assertThat(view.stages()).extracting(JourneyService.StageView::title)
                .containsExactly("Apresentação", "O que é Git", "Repositórios", "Primeiro commit");
        var copies = resources.findByClassroomIdOrderByUpdatedAtDesc(classroom.getId());
        assertThat(copies).hasSize(4).allSatisfy(copy -> {
            assertThat(copy.isLibraryVisible()).isFalse();
            assertThat(copy.getSourceReference())
                    .isEqualTo(JourneyDraftMaterializationService.libraryReference(material.id(), material.revision()));
            assertThat(copy.isCopyProtected()).isTrue();
            assertThat(copy.getSubject()).isEqualTo("Versionamento");
            assertThat(copy.getOutlineParserVersion()).isNotNull();
            assertThat(copy.getContentSha256()).matches("[0-9a-f]{64}");
            // source_* = origin at snapshot time (same semantics as every import path);
            // content_sha256 = the copy's own body.
            assertThat(copy.getSourceContentSha256()).isEqualTo(material.contentSha256());
            assertThat(copy.getContentSha256()).isNotEqualTo(material.contentSha256());
        });
        // Only the stage that shows the image references it (asset authorization is per body).
        assertThat(copies).filteredOn(copy -> copy.getBody() != null && copy.getBody().contains("ramuvi-asset:" + asset)).hasSize(1);
        assertThat(copies).filteredOn(copy -> copy.getBody() != null && copy.getBody().contains("```mermaid")).hasSize(1);
        assertThat(usage.usage(material.id()).journeys()).hasSize(4)
                .allSatisfy(row -> {
                    assertThat(row.kind()).isEqualTo(LearningResourceUsageService.UsageKind.STRUCTURED);
                    assertThat(row.refreshAllowed()).isFalse();
                    assertThat(row.updateAvailable()).isFalse();
                });
    }

    @Test
    void laterLibraryEditNeverChangesThePublishedJourneyAndOldPreviewIsRefused() throws Exception {
        var material = material(richBody(png()));
        var staleDraft = preview(material.id(), ContentIngestionService.LibraryOrganization.STRUCTURED);
        var whole = materialize(classroom.getId(), preview(material.id(), ContentIngestionService.LibraryOrganization.WHOLE));
        journeyService.publish(whole.id());
        var structured = materialize(otherClassroom.getId(), preview(material.id(), ContentIngestionService.LibraryOrganization.STRUCTURED));

        library.updateLibrary(material.id(), new LearningResourceService.LibraryResourceInput(
                "Git e GitHub", "Material de referência", material.body() + "\n\nNovo parágrafo.", LearningResourceFormat.MARKDOWN,
                LearningResourceSourceType.MARKDOWN, null, null, "Versionamento", List.of("git"), "pt-BR"));

        var published = firstStage(whole.id());
        assertThat(published.getResourceSnapshotBody()).doesNotContain("Novo parágrafo.");
        assertThat(published.getResourceSnapshotRevision()).isEqualTo(material.revision());
        var rows = usage.usage(material.id()).journeys();
        assertThat(rows).filteredOn(row -> row.journeyId().equals(whole.id())).singleElement()
                .satisfies(row -> assertThat(row.updateAvailable()).isTrue());
        assertThat(rows).filteredOn(row -> row.journeyId().equals(structured.id()))
                .isNotEmpty().allSatisfy(row -> {
                    assertThat(row.updateAvailable()).isTrue();
                    assertThat(row.refreshAllowed()).isFalse();
                });
        // The preview was prepared from the previous revision: materializing it is refused.
        assertThatThrownBy(() -> materialize(classroom.getId(), staleDraft))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Gere a prévia novamente");
        // Explicit refresh is the only way the linked Journey changes.
        journeyService.refreshStageResource(whole.id(), published.getId(), new JourneyService.RefreshInput(null, true));
        assertThat(firstStage(whole.id()).getResourceSnapshotBody())
                .contains("Novo parágrafo.");
    }

    @Test
    void refusesForeignLinksUnknownMediaAndArchivedOrigins() throws Exception {
        var material = material(richBody(png()));
        var other = material("# Outro\n\nTexto.");
        var draft = preview(material.id(), ContentIngestionService.LibraryOrganization.WHOLE);
        var item = draft.sections().getFirst().items().getFirst();

        // A WHOLE item may only link the origin of its own draft.
        var foreign = new ContentIngestionService.DraftView(draft.title(), null, ContentIngestionSource.LIBRARY, null,
                List.of(new ContentIngestionService.DraftSection("M", null, List.of(new ContentIngestionService.DraftItem(
                        item.title(), null, item.type(), null, null, other.id())))), null, draft.origin());
        assertThatThrownBy(() -> materialize(classroom.getId(), foreign)).isInstanceOf(IllegalArgumentException.class);

        // Other sources cannot smuggle a Library link.
        var smuggled = new ContentIngestionService.DraftView("X", null, ContentIngestionSource.MARKDOWN, null,
                List.of(new ContentIngestionService.DraftSection("M", null, List.of(new ContentIngestionService.DraftItem(
                        "Y", null, DraftItemType.CONTENT, null, null, material.id())))));
        assertThatThrownBy(() -> materialize(classroom.getId(), smuggled)).isInstanceOf(IllegalArgumentException.class);

        // Edited structured bodies are validated like any save: unknown media is refused.
        var structured = preview(material.id(), ContentIngestionService.LibraryOrganization.STRUCTURED);
        var edited = new ContentIngestionService.DraftView(structured.title(), null, ContentIngestionSource.LIBRARY, null,
                List.of(new ContentIngestionService.DraftSection("M", null, List.of(new ContentIngestionService.DraftItem(
                        "Editado", null, DraftItemType.CONTENT, "![x](ramuvi-asset:" + UUID.randomUUID() + ")", null)))),
                null, structured.origin());
        assertThatThrownBy(() -> materialize(classroom.getId(), edited))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("imagens");
        assertThat(journeys.findByClassroomIdOrderByUpdatedAtDesc(classroom.getId())).isEmpty();

        library.archiveLibrary(material.id());
        assertThatThrownBy(() -> materialize(classroom.getId(), draft)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> preview(material.id(), null)).isInstanceOf(IllegalArgumentException.class);
    }
}
