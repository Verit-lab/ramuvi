package br.com.arenadev.content;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** v0.13.0 I7 (ADR-0082): opt-in static HTML blocks and their allowlist. */
class HtmlStaticPolicyTest {
    private static final String ASSET = "8f0c1f6e-0b6a-4a55-9d4c-2c9f5c3d1e77";

    @Test
    void allowedStructuresPass() {
        String html = """
                <table><caption>Notas</caption><thead><tr><th scope="col" colspan="2">Aluno</th></tr></thead>
                <tbody><tr><td rowspan="2">Ana</td><td>9<sup>1</sup></td></tr></tbody></table>
                <figure><img src="ramuvi-asset:%s" alt="Esquema"><figcaption>H<sub>2</sub>O</figcaption></figure>
                <details open><summary>Ver resposta</summary><p><strong>42</strong> <abbr title="Resposta">R</abbr></p></details>
                <ol start="3"><li>três</li></ol><blockquote>citação</blockquote>
                """.formatted(ASSET);
        assertThat(HtmlStaticPolicy.violations(html)).isEmpty();
        assertThat(HtmlStaticPolicy.assetReferences(html)).containsExactly(UUID.fromString(ASSET));
    }

    @Test
    void activeOrOutOfPolicyContentIsReported() {
        String hostile = """
                <script>alert(1)</script><style>p{}</style><iframe src="https://x"></iframe>
                <p onclick="alert(2)" style="color:red" class="x" id="y">a</p>
                <a href="javascript:alert(3)">link</a><form><input></form><h2>Título</h2>
                <img src="https://evil.example/a.png" onerror="alert(4)"><td colspan="9999">x</td>
                <th scope="javascript">y</th><svg><circle/></svg><object data="x"></object>
                """;
        List<String> problems = HtmlStaticPolicy.violations(hostile);
        assertThat(problems).contains("elemento <script>", "elemento <style>", "elemento <iframe>",
                "atributo onclick em <p>", "atributo style em <p>", "atributo class em <p>", "atributo id em <p>",
                "elemento <a>", "elemento <form>", "elemento <input>", "elemento <h2>", "atributo src em <img>",
                "atributo onerror em <img>", "elemento <svg>", "elemento <object>");
    }

    @Test
    void onlyExplicitBlocksAreHtmlAndSavingRefusesInvalidOnes() {
        String historical = "# Aula\n\n<script>alert(1)</script>\n\n<div onclick=\"x\">texto</div>";
        assertThat(HtmlStaticPolicy.blocks(historical)).as("raw HTML outside the block stays ignored").isEmpty();
        HtmlStaticPolicy.requireValid(historical);

        String code = "```html\n<script>exemplo didático</script>\n```";
        assertThat(HtmlStaticPolicy.blocks(code)).as("an html code example is not static HTML").isEmpty();

        String valid = "# Aula\n\n```html-static\n<table><tr><td colspan=\"2\">x</td></tr></table>\n```";
        assertThat(HtmlStaticPolicy.blocks(valid)).hasSize(1);
        HtmlStaticPolicy.requireValid(valid);

        String invalid = "```html-static\n<p onclick=\"alert(1)\">x</p>\n```";
        assertThatThrownBy(() -> HtmlStaticPolicy.requireValid(invalid))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("atributo onclick em <p>");
    }

    @Test
    void blocksNeverCreateSectionsAndTheirImagesAreReferences() {
        String body = "# A\n\n```html-static\n<figure><img src=\"ramuvi-asset:" + ASSET + "\" alt=\"x\"></figure>\n```\n\n## B";
        var document = new ContentCanonicalizer().canonicalize("t", body, LearningResourceFormat.MARKDOWN,
                null, null, List.of(), null);
        assertThat(document.sections().getFirst().children()).extracting(CanonicalDocument.Section::title).containsExactly("B");
        assertThat(ContentCanonicalizer.assetReferences(body)).containsExactly(UUID.fromString(ASSET));
    }
}
