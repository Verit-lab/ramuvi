package br.com.arenadev.wordcloud;

import java.text.Normalizer;
import java.util.Locale;

public final class WordCloudTextNormalizer {
    private WordCloudTextNormalizer() {
    }

    /** Use a stable readable label for known aliases, without changing the original response. */
    public static String display(String raw, String normalized) {
        return switch (normalized) {
            case "deepfake" -> "Deepfake";
            case "cyberbullying" -> "Cyberbullying";
            case "fake news" -> "Fake news";
            default -> raw;
        };
    }

    public static String normalize(String value) {
        if (value == null) return "";
        String normalized = Normalizer.normalize(value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}\\s-]", " ")
                .replaceAll("\\s+", " ")
                .trim();
        // Closed, whole-expression aliases: spelling variants only, never semantic guessing.
        return switch (normalized.replace('-', ' ').replaceAll("\\s+", " ")) {
            case "deepfake", "deep fake", "deapfake", "deap fake" -> "deepfake";
            case "deepfakes", "deep fakes", "deapfakes", "deap fakes" -> "deepfake";
            case "cyberbullying", "cyber bullying" -> "cyberbullying";
            case "fake news", "fakenews" -> "fake news";
            default -> normalized;
        };
    }
}
