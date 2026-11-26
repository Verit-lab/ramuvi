package br.com.arenadev.content;

import br.com.arenadev.content.ingestion.ContentFileExtractionService;
import br.com.arenadev.content.ingestion.ContentIngestionSource;
import br.com.arenadev.content.ingestion.LibraryIngestionService;
import br.com.arenadev.content.ingestion.NotionPageProvider;
import br.com.arenadev.content.ingestion.TextSourceAdapter;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LibraryIngestionServiceTest {
    private final ContentFileExtractionService files = mock(ContentFileExtractionService.class);
    private final NotionPageProvider notion = mock(NotionPageProvider.class);
    private final br.com.arenadev.content.ingestion.NotionMediaImporter mediaImporter =
            mock(br.com.arenadev.content.ingestion.NotionMediaImporter.class);
    private final LibraryIngestionService service = new LibraryIngestionService(
            new ContentCanonicalizer(), files, notion, new TextSourceAdapter(),
            mediaImporter
    );

    @Test
    void markdownPreviewPreservesHierarchyWithoutAiAndCarriesEditorialMetadata() {
        var preview = service.preview(new LibraryIngestionService.PreviewRequest(
                ContentIngestionSource.MARKDOWN,
                null,
                "Material da UC",
                "Banco de Dados",
                List.of("SQL", "SELECT"),
                "pt-BR",
                """
                # SQL Essencial
                ## Consultas
                ### SELECT
                Consulta dados.
                ### WHERE
                Filtra linhas.
                """,
                null,
                "sql.md"
        ));

        assertThat(preview.title()).isEqualTo("SQL Essencial");
        assertThat(preview.subject()).isEqualTo("Banco de Dados");
        assertThat(preview.tags()).containsExactly("SQL", "SELECT");
        assertThat(preview.outline()).hasSize(1);
        assertThat(preview.outline().getFirst().children().getFirst().title()).isEqualTo("Consultas");
        assertThat(preview.structureAnalysis().mode()).isEqualTo("DETERMINISTIC");
        assertThat(preview.structureAnalysis().aiRecommended()).isFalse();
        assertThat(preview.sourceReference()).isEqualTo("sql.md");
    }

    @Test
    void urlPreviewStaysReferenceOnlyAndNeverPretendsToHaveContent() {
        var preview = service.preview(new LibraryIngestionService.PreviewRequest(
                ContentIngestionSource.URL,
                "Documentação",
                null,
                "APIs",
                List.of("HTTP"),
                "pt-BR",
                null,
                "https://example.com/docs",
                "Docs"
        ));

        assertThat(preview.format()).isEqualTo(LearningResourceFormat.LINK);
        assertThat(preview.body()).isNull();
        assertThat(preview.outline()).isEmpty();
        assertThat(preview.structureAnalysis().mode()).isEqualTo("REFERENCE_ONLY");
    }

    @Test
    void notionWithoutAuthorizedProviderKeepsAReferenceInsteadOfScraping() {
        when(notion.isConfigured()).thenReturn(false);

        var preview = service.preview(new LibraryIngestionService.PreviewRequest(
                ContentIngestionSource.NOTION,
                "Página",
                null,
                null,
                List.of(),
                "pt-BR",
                null,
                "https://example.notion.site/Pagina-1234567890abcdef1234567890abcdef",
                "Notion"
        ));

        assertThat(preview.sourceType()).isEqualTo(LearningResourceSourceType.NOTION);
        assertThat(preview.format()).isEqualTo(LearningResourceFormat.LINK);
        assertThat(preview.structureAnalysis().mode()).isEqualTo("REFERENCE_ONLY");
    }

    @Test
    void longPlainTextRetainsEveryParagraph() {
        String content = java.util.stream.IntStream.rangeClosed(1, 80)
                .mapToObj(i -> "Parágrafo de estudo número " + i + ".")
                .collect(java.util.stream.Collectors.joining("\n\n"));
        var preview = service.preview(new LibraryIngestionService.PreviewRequest(
                ContentIngestionSource.TEXT, "Material", null, null, List.of(), null, content, null, null));
        assertThat(preview.body()).isEqualTo(content);
    }

    @Test
    void acceptsModernNotionLinkAndPastedSnapshotWithoutCredentials() {
        when(notion.isConfigured()).thenReturn(false);
        var preview = service.preview(new LibraryIngestionService.PreviewRequest(
                ContentIngestionSource.NOTION, null, null, null, List.of(), null,
                "# Material\n\n#### Detalhe\n\nConteúdo.", "https://app.notion.com/p/workspace/Material-1234567890abcdef1234567890abcdef?source=copy_link", null));
        assertThat(preview.format()).isEqualTo(LearningResourceFormat.MARKDOWN);
        assertThat(preview.sourceReference()).isEqualTo("12345678-90ab-cdef-1234-567890abcdef");
        assertThat(preview.body()).contains("Conteúdo.");
    }

    @Test
    void notionMediaIsInternalizedInPlaceWithoutCreatingSectionsAndReportedPerItem() {
        UUID asset = UUID.randomUUID();
        var image = new NotionPageProvider.NotionMedia(NotionPageProvider.NotionMedia.Kind.NOTION_FILE,
                "https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png?X-Amz-Signature=s", "Diagrama");
        var pdf = new NotionPageProvider.NotionMedia(NotionPageProvider.NotionMedia.Kind.UNSUPPORTED, null, "pdf");
        when(notion.isConfigured()).thenReturn(true);
        when(notion.fetch(org.mockito.ArgumentMatchers.anyString())).thenReturn(new NotionPageProvider.NotionPageSnapshot(
                "1234567890abcdef1234567890abcdef", "Aula", List.of(
                new NotionPageProvider.NotionBlock("b1", "heading_1", 1, "Modelagem"),
                new NotionPageProvider.NotionBlock("b2", "paragraph", 0, "Texto antes."),
                new NotionPageProvider.NotionBlock("b3", "image", 0, null, image),
                new NotionPageProvider.NotionBlock("b4", "pdf", 0, null, pdf),
                new NotionPageProvider.NotionBlock("b5", "heading_2", 2, "Depois"))));
        when(mediaImporter.importMedia(image, 1, 0)).thenReturn(new br.com.arenadev.content.ingestion.NotionMediaImporter.Imported(
                "![Diagrama](ramuvi-asset:" + asset + " \"Diagrama\")",
                new br.com.arenadev.content.ingestion.NotionMediaImporter.MediaImportItem(1,
                        br.com.arenadev.content.ingestion.NotionMediaImporter.Status.IMPORTED, "Diagrama", "Importada.")));
        when(mediaImporter.importMedia(pdf, 2, 1)).thenReturn(new br.com.arenadev.content.ingestion.NotionMediaImporter.Imported(
                "> Mídia não importada (item 2): não suportado",
                new br.com.arenadev.content.ingestion.NotionMediaImporter.MediaImportItem(2,
                        br.com.arenadev.content.ingestion.NotionMediaImporter.Status.SKIPPED, "Anexo 2", "não suportado")));

        var preview = service.preview(new LibraryIngestionService.PreviewRequest(ContentIngestionSource.NOTION,
                null, null, null, List.of(), "pt-BR", null,
                "https://www.notion.so/Aula-1234567890abcdef1234567890abcdef", "Notion"));

        assertThat(preview.body()).contains("Texto antes.\n\n![Diagrama](ramuvi-asset:" + asset, "> Mídia não importada (item 2)")
                .doesNotContain("amazonaws", "Signature");
        assertThat(ContentCanonicalizer.assetReferences(preview.body())).containsExactly(asset);
        assertThat(preview.media()).extracting(item -> item.status().name()).containsExactly("IMPORTED", "SKIPPED");
        // Media never become chapters: the outline is only the real headings.
        assertThat(preview.outline()).extracting(CanonicalDocument.Section::title).containsExactly("Aula", "Modelagem");
        assertThat(preview.outline().get(1).children()).extracting(CanonicalDocument.Section::title)
                .containsExactly("Depois");
    }
}
