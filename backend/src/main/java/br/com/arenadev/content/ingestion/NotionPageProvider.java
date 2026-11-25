package br.com.arenadev.content.ingestion;

import java.util.List;

/** Authorized infrastructure boundary for reading a Notion page snapshot. */
public interface NotionPageProvider {
    boolean isConfigured();
    NotionPageSnapshot fetch(String pageId);

    record NotionPageSnapshot(String pageId, String title, List<NotionBlock> blocks) {
        public NotionPageSnapshot { blocks = blocks == null ? List.of() : List.copyOf(blocks); }
    }
    record NotionBlock(String id, String type, int headingLevel, String text, NotionMedia media) {
        public NotionBlock(String id, String type, int headingLevel, String text) {
            this(id, type, headingLevel, text, null);
        }
    }

    /**
     * A media block (v0.13.0 I4). {@code url} may be a temporary signed Notion URL: it is only
     * used to internalize the file during import and is never persisted or shown.
     */
    record NotionMedia(Kind kind, String url, String caption) {
        public enum Kind { NOTION_FILE, EXTERNAL, UNSUPPORTED }
    }
}
