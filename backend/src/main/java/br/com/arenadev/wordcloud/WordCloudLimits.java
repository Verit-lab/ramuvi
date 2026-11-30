package br.com.arenadev.wordcloud;

/** Shared bounds for authoring and runtime. Persistence widens both checks in V86. */
public final class WordCloudLimits {
    public static final int MIN_RESPONSES = 1;
    public static final int MAX_RESPONSES = 10;

    private WordCloudLimits() {}

    public static boolean validResponseCount(int count) {
        return count >= MIN_RESPONSES && count <= MAX_RESPONSES;
    }

    public static String responseRange() {
        return MIN_RESPONSES + " e " + MAX_RESPONSES;
    }
}
