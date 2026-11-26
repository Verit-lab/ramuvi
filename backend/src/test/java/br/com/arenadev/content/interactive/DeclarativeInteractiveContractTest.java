package br.com.arenadev.content.interactive;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DeclarativeInteractiveContractTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    void sharedConformanceCasesAgreeWithServerContract() throws Exception {
        Path fixture = Path.of("../frontend/tests/fixtures/declarative-interactive-v1.json");
        if (!Files.exists(fixture)) fixture = Path.of("frontend/tests/fixtures/declarative-interactive-v1.json");
        var cases = JSON.readTree(Files.readString(fixture));
        assertThat(cases.size()).isGreaterThanOrEqualTo(30);
        for (var item : cases) {
            String name = item.get("name").asText();
            byte[] bytes = JSON.writeValueAsBytes(item.get("document"));
            if (item.get("valid").asBoolean()) {
                String canonical = DeclarativeInteractiveContract.validate(bytes);
                assertThat(JSON.readTree(canonical)).as(name).isEqualTo(item.get("document"));
                assertThat(DeclarativeInteractiveContract.validate(canonical.getBytes(StandardCharsets.UTF_8))).isEqualTo(canonical);
            } else {
                assertThatThrownBy(() -> DeclarativeInteractiveContract.validate(bytes)).as(name).isInstanceOf(IllegalArgumentException.class);
            }
        }
    }

    @Test
    void rawInputRejectsDuplicateKeysTrailingDocumentsAndNonIntegerSyntax() {
        String valid = """
                {"version":1,"title":"x","states":[],"components":[{"id":"a","kind":"text","text":"literal"}]}
                """;
        assertThat(DeclarativeInteractiveContract.validate(valid.getBytes(StandardCharsets.UTF_8))).contains("\"version\":1");
        for (String bad : new String[]{
                valid.replace("\"version\":1", "\"version\":1,\"version\":1"),
                valid.replace("\"text\":\"literal\"", "\"text\":\"literal\",\"text\":\"other\""),
                valid + "{}", valid.replace("\"version\":1", "\"version\":1.0"),
                valid.replace("\"version\":1", "\"version\":1e0"),
                "[[[[[[[[[[[[[[[[0]]]]]]]]]]]]]]]]",
                valid.replace("\"literal\"", "\"" + "x".repeat(2001) + "\"")
        }) assertThatThrownBy(() -> DeclarativeInteractiveContract.validate(bad.getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsOversizeAndInvalidEncodingBeforeParsing() {
        for (byte[] bad : new byte[][]{new byte[0], new byte[DeclarativeInteractiveContract.MAX_BYTES + 1],
                {(byte) 0xff}, "{}".getBytes(StandardCharsets.UTF_16LE)})
            assertThatThrownBy(() -> DeclarativeInteractiveContract.validate(bad)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void doesNotEchoAttackerControlledKeysOrValuesInError() {
        String input = "{\"attacker_secret\":\"test-canary\"}";
        assertThatThrownBy(() -> DeclarativeInteractiveContract.validate(input.getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageNotContaining("attacker_secret").hasMessageNotContaining("test-canary");
    }
}
