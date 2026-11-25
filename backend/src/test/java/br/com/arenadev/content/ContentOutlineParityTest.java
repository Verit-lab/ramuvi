package br.com.arenadev.content;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Backend half of the outline parity contract (ADR-0080). The same fixture file is read by
 * {@code frontend/tests/content-anchors.test.ts}; both must agree on every heading.
 */
class ContentOutlineParityTest {
    private final ContentCanonicalizer canonicalizer = new ContentCanonicalizer();

    record Expected(int level, String title, String anchor) {
    }

    static JsonNode fixtures() {
        try (InputStream in = ContentOutlineParityTest.class.getResourceAsStream("/content/outline-parity.json")) {
            return JsonMapper.builder().build().readTree(in);
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
    }

    @Test
    void fixturesDeclareTheCurrentParserVersion() {
        assertThat(fixtures().get("parserVersion").asString()).isEqualTo(ContentCanonicalizer.PARSER_VERSION);
    }

    @TestFactory
    Stream<DynamicTest> backendOutlineMatchesEveryFixture() {
        List<DynamicTest> tests = new ArrayList<>();
        for (JsonNode fixture : fixtures().get("fixtures")) {
            tests.add(DynamicTest.dynamicTest(fixture.get("name").asString(), () -> {
                var document = canonicalizer.canonicalize("Material", fixture.get("markdown").asString(),
                        LearningResourceFormat.MARKDOWN, null, null, List.of(), "pt-BR");
                List<Expected> expected = new ArrayList<>();
                for (JsonNode heading : fixture.get("headings")) {
                    expected.add(new Expected(heading.get("level").asInt(), heading.get("title").asString(),
                            heading.get("anchor").asString()));
                }
                assertThat(flatten(document.sections())).containsExactlyElementsOf(expected);
            }));
        }
        return tests.stream();
    }

    @Test
    void everyAnchorSatisfiesTheNavigationContract() {
        for (JsonNode fixture : fixtures().get("fixtures")) {
            var document = canonicalizer.canonicalize("Material", fixture.get("markdown").asString(),
                    LearningResourceFormat.MARKDOWN, null, null, List.of(), "pt-BR");
            for (Expected heading : flatten(document.sections())) {
                assertThat(heading.anchor()).matches("[a-z0-9]+(?:-[a-z0-9]+)*").hasSizeLessThanOrEqualTo(220);
            }
        }
    }

    private static List<Expected> flatten(List<CanonicalDocument.Section> sections) {
        List<Expected> result = new ArrayList<>();
        for (CanonicalDocument.Section section : sections) {
            result.add(new Expected(section.level(), section.title(), section.anchor()));
            result.addAll(flatten(section.children()));
        }
        return result;
    }
}
