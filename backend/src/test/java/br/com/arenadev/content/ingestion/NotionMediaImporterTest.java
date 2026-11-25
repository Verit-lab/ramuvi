package br.com.arenadev.content.ingestion;

import br.com.arenadev.content.ContentCanonicalizer;
import br.com.arenadev.content.media.ContentAssetService;
import br.com.arenadev.content.media.RasterImageProcessor;
import br.com.arenadev.content.media.SafeMediaFetcher;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** v0.13.0 I4: one report item per media block; failures never drop content or leak URLs. */
class NotionMediaImporterTest {
    private static final String SIGNED = "https://prod-files-secure.s3.us-west-2.amazonaws.com/x/img.png?X-Amz-Signature=secret";

    private final SafeMediaFetcher fetcher = mock(SafeMediaFetcher.class);
    private final RasterImageProcessor raster = mock(RasterImageProcessor.class);
    private final ContentAssetService assets = mock(ContentAssetService.class);
    private final NotionMediaImporter importer = new NotionMediaImporter(fetcher, raster, assets, 2);
    private final UUID assetId = UUID.randomUUID();

    private void downloadable() {
        when(fetcher.fetch(SIGNED)).thenReturn(new SafeMediaFetcher.Fetched(new byte[] {1}, "image/png"));
        when(raster.process(any())).thenReturn(new RasterImageProcessor.Processed(new byte[] {2}, "image/png", 3, 4));
        when(assets.store(eq(ContentAssetService.TEACHER_OWNER), any(), eq("image/png"), eq(3), eq(4)))
                .thenReturn(new ContentAssetService.AssetView(assetId, "image/png", 1, 3, 4, Instant.now()));
    }

    private static NotionPageProvider.NotionMedia media(NotionPageProvider.NotionMedia.Kind kind, String url, String caption) {
        return new NotionPageProvider.NotionMedia(kind, url, caption);
    }

    @Test
    void notionFileIsInternalizedAndOnlyTheLogicalReferenceRemains() {
        downloadable();
        var withCaption = importer.importMedia(media(NotionPageProvider.NotionMedia.Kind.NOTION_FILE, SIGNED, "Diagrama ER"), 1, 0);
        assertThat(withCaption.item().status()).isEqualTo(NotionMediaImporter.Status.IMPORTED);
        assertThat(withCaption.markdown()).isEqualTo("![Diagrama ER](ramuvi-asset:" + assetId + " \"Diagrama ER\")");
        assertThat(ContentCanonicalizer.assetReferences(withCaption.markdown())).containsExactly(assetId);

        var withoutCaption = importer.importMedia(media(NotionPageProvider.NotionMedia.Kind.NOTION_FILE, SIGNED, ""), 2, 1);
        assertThat(withoutCaption.item().status()).isEqualTo(NotionMediaImporter.Status.REVIEW);
        assertThat(withoutCaption.item().message()).contains("texto alternativo");
        for (var result : new NotionMediaImporter.Imported[] {withCaption, withoutCaption}) {
            assertThat(result.markdown() + result.item()).doesNotContain("amazonaws", "Signature", "https://");
        }
    }

    @Test
    void externalImagesAndAttachmentsAreReportedNotDownloaded() {
        var external = importer.importMedia(media(NotionPageProvider.NotionMedia.Kind.EXTERNAL, "https://evil.example/a.png", "Logo"), 1, 0);
        assertThat(external.item().status()).isEqualTo(NotionMediaImporter.Status.SKIPPED);
        assertThat(external.markdown()).startsWith("> Mídia não importada (item 1)").doesNotContain("evil.example");
        var pdf = importer.importMedia(media(NotionPageProvider.NotionMedia.Kind.UNSUPPORTED, null, "pdf"), 2, 0);
        assertThat(pdf.item().status()).isEqualTo(NotionMediaImporter.Status.SKIPPED);
        verify(fetcher, never()).fetch(anyString());
    }

    @Test
    void aFailedImageIsSkippedWithItsReasonAndTheLimitIsEnforced() {
        when(fetcher.fetch(SIGNED)).thenThrow(new SafeMediaFetcher.FetchRejected("O endereço da imagem não é permitido."));
        var blocked = importer.importMedia(media(NotionPageProvider.NotionMedia.Kind.NOTION_FILE, SIGNED, "X"), 1, 0);
        assertThat(blocked.item().status()).isEqualTo(NotionMediaImporter.Status.SKIPPED);
        assertThat(blocked.item().message()).isEqualTo("O endereço da imagem não é permitido.");
        assertThat(blocked.markdown()).doesNotContain("amazonaws");

        var overLimit = importer.importMedia(media(NotionPageProvider.NotionMedia.Kind.NOTION_FILE, SIGNED, "Y"), 3, 2);
        assertThat(overLimit.item().status()).isEqualTo(NotionMediaImporter.Status.SKIPPED);
        assertThat(overLimit.item().message()).contains("Limite de 2 imagens");
    }
}
