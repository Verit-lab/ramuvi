package br.com.arenadev.content;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class InteractiveSlotsTest {
    private static final String FENCE = "```ramuvi-interactive\n";
    private static final String CLOSE = "\n```\n";

    @Test
    void readsOnlyExplicitMarkdownFencesInOrder() {
        assertThat(InteractiveSlots.extract("# Intro\n\n" + FENCE + "sim_a" + CLOSE + "\nTexto.\n\n" + FENCE + "sim_b" + CLOSE))
                .containsExactly("sim_a", "sim_b");
        assertThat(InteractiveSlots.extract("````markdown\n" + FENCE + "example" + CLOSE + "````"))
                .isEmpty();
        assertThat(InteractiveSlots.extract("`ramuvi-interactive`\n\n[sim](https://example.invalid)")).isEmpty();
    }

    @Test
    void rejectsAmbiguousNestedDuplicateAndMalformedSlots() {
        for (String invalid : new String[]{
                FENCE + "sim_a" + CLOSE + "\n" + FENCE + "sim_a" + CLOSE,
                FENCE + "constructor" + CLOSE,
                FENCE + "sim_a\nsim_b" + CLOSE,
                FENCE + "https://example.invalid" + CLOSE,
                "> " + FENCE.replace("\n", "\n> ") + "sim_a\n> ```\n",
                "```ramuvi-interactive extra\nsim_a" + CLOSE})
            assertThatThrownBy(() -> InteractiveSlots.extract(invalid)).isInstanceOf(IllegalArgumentException.class);
    }
}
