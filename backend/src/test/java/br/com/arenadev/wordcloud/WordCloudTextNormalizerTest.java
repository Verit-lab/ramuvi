package br.com.arenadev.wordcloud;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class WordCloudTextNormalizerTest {
    @Test
    void groupsOnlyKnownSpellingAliasesAndPreservesMeaningfulExpressions() {
        for (String value : new String[]{"Deep fake", "deapfake", "DEAP-FAKE", "deepfakes", "Deepfake!"}) {
            assertThat(WordCloudTextNormalizer.normalize(value)).isEqualTo("deepfake");
        }
        assertThat(WordCloudTextNormalizer.normalize("Cyber bullying")).isEqualTo("cyberbullying");
        assertThat(WordCloudTextNormalizer.normalize("FakeNews")).isEqualTo("fake news");
        assertThat(WordCloudTextNormalizer.normalize("programação!")).isEqualTo("programacao");
        assertThat(WordCloudTextNormalizer.normalize("agente")).isNotEqualTo(WordCloudTextNormalizer.normalize("a gente"));
        assertThat(WordCloudTextNormalizer.normalize("Golpes e phishing")).isNotEqualTo("golpes");
        assertThat(WordCloudTextNormalizer.normalize("deepfake e fraude")).isEqualTo("deepfake e fraude");
        assertThat(WordCloudTextNormalizer.display("deap fake", "deepfake")).isEqualTo("Deepfake");
    }
}
