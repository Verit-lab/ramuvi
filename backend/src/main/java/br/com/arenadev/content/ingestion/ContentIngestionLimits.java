package br.com.arenadev.content.ingestion;

import java.text.NumberFormat;
import java.util.Locale;

/**
 * One size limit for every analysis and import path (pasted text, Markdown,
 * Notion, files). Analysis is linear and stays well under a second at the
 * limit; it exists to bound request size and the drafts a teacher reviews.
 */
public final class ContentIngestionLimits {
    public static final int MAX_ANALYSIS_CHARACTERS = 1_000_000;

    public static final int MAX_TITLE_CHARACTERS = 180;

    private ContentIngestionLimits() {}

    static String suggestedTitle(String value) {
        if (value == null) return null;
        if (value.codePointCount(0, value.length()) <= MAX_TITLE_CHARACTERS) return value;
        return value.substring(0, value.offsetByCodePoints(0, MAX_TITLE_CHARACTERS - 1)).stripTrailing() + "…";
    }

    static void requireValidTitle(String value, String label) {
        if (value != null && value.codePointCount(0, value.length()) > MAX_TITLE_CHARACTERS)
            throw new IllegalArgumentException(label + " deve ter no máximo 180 caracteres. Edite o título na revisão.");
    }

    public static void requireWithinAnalysisLimit(String content) {
        if (content != null && content.length() > MAX_ANALYSIS_CHARACTERS) {
            throw new IllegalArgumentException(tooLongMessage(content.length()));
        }
    }

    static String tooLongMessage(long characters) {
        String size = NumberFormat.getIntegerInstance(Locale.forLanguageTag("pt-BR")).format(characters);
        return "O material tem " + size + " caracteres e o limite por análise é de 1 milhão. "
                + "Divida o material em partes e importe cada uma separadamente.";
    }
}
