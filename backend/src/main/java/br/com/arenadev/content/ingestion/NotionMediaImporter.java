package br.com.arenadev.content.ingestion;

import br.com.arenadev.content.media.ContentAssetService;
import br.com.arenadev.content.media.RasterImageProcessor;
import br.com.arenadev.content.media.SafeMediaFetcher;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Internalizes Notion media during import (v0.13.0 I4, docs/v0.13.0/MEDIA_SECURITY.md).
 *
 * <p>Notion-hosted files have temporary signed URLs: they are downloaded through
 * {@link SafeMediaFetcher}, validated/re-encoded and stored as managed assets, so the canonical
 * body only holds {@code ramuvi-asset:} references. External images and attachments are not
 * downloaded. Every media block yields one report item; a failure never drops the document and
 * leaves a visible placeholder where the media was. URLs are never persisted or reported.</p>
 */
@Component
public class NotionMediaImporter {
    public enum Status { IMPORTED, REVIEW, SKIPPED }

    /** One line of the import report shown before the teacher confirms. */
    public record MediaImportItem(int position, Status status, String label, String message) {
    }

    public record Imported(String markdown, MediaImportItem item) {
    }

    private final SafeMediaFetcher fetcher;
    private final RasterImageProcessor raster;
    private final ContentAssetService assets;
    private final int maxImages;

    public NotionMediaImporter(SafeMediaFetcher fetcher, RasterImageProcessor raster, ContentAssetService assets,
                               @Value("${app.media.import.max-images-per-import}") int maxImages) {
        this.fetcher = fetcher;
        this.raster = raster;
        this.assets = assets;
        this.maxImages = maxImages;
    }

    public Imported importMedia(NotionPageProvider.NotionMedia media, int position, int importedSoFar) {
        String caption = clean(media.caption());
        String label = media.kind() == NotionPageProvider.NotionMedia.Kind.UNSUPPORTED
                ? "Anexo " + position + (caption == null ? "" : " (" + caption + ")")
                : caption == null ? "Imagem " + position : caption;
        return switch (media.kind()) {
            case UNSUPPORTED -> skipped(position, label, "Anexos, vídeos, PDFs e incorporações não são importados nesta versão.");
            case EXTERNAL -> skipped(position, label,
                    "Imagem externa não é baixada automaticamente. Envie a imagem pelo editor.");
            case NOTION_FILE -> importFile(media, caption, label, position, importedSoFar);
        };
    }

    private Imported importFile(NotionPageProvider.NotionMedia media, String caption, String label,
                                int position, int importedSoFar) {
        if (importedSoFar >= maxImages) {
            return skipped(position, label, "Limite de " + maxImages + " imagens por importação atingido.");
        }
        try {
            var fetched = fetcher.fetch(media.url());
            var processed = raster.process(fetched.bytes());
            var asset = assets.store(ContentAssetService.TEACHER_OWNER, processed.bytes(), processed.mimeType(),
                    processed.width(), processed.height());
            String alt = caption == null ? "Imagem importada do Notion" : inert(caption);
            String markdown = "![" + inert(alt) + "](" + asset.reference()
                    + (caption == null ? "" : " \"" + inert(caption).replace("\"", "'") + "\"") + ")";
            return caption == null
                    ? new Imported(markdown, new MediaImportItem(position, Status.REVIEW, label,
                    "Importada. Descreva a imagem (texto alternativo) antes de publicar."))
                    : new Imported(markdown, new MediaImportItem(position, Status.IMPORTED, label, "Importada."));
        } catch (IllegalArgumentException rejected) {
            return skipped(position, label, rejected.getMessage());
        } catch (IllegalStateException failed) {
            return skipped(position, label, "Não foi possível guardar a imagem. Tente novamente mais tarde.");
        }
    }

    private static Imported skipped(int position, String label, String reason) {
        String placeholder = "> Mídia não importada (item " + position + "): " + inert(reason);
        return new Imported(placeholder, new MediaImportItem(position, Status.SKIPPED, label, reason));
    }

    private static String inert(String value) {
        return value.replaceAll("[\\[\\]\\r\\n]", " ").replaceAll("\\s+", " ").trim();
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
