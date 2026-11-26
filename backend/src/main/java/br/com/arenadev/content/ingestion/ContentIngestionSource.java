package br.com.arenadev.content.ingestion;

public enum ContentIngestionSource {
    AI,
    TEMPLATE,
    TEXT,
    MARKDOWN,
    FILE,
    URL,
    NOTION,
    /** A Library material reused to start a Journey (v0.13.1); resolved and authorized by the backend. */
    LIBRARY
}
