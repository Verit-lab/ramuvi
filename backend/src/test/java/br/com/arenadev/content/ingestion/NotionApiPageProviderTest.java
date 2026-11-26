package br.com.arenadev.content.ingestion;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.JsonNode;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class NotionApiPageProviderTest {
    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void preservesRichTextAndOnlyCreatesSafeHttpLinks() throws Exception {
        var content = json.readTree("""
            [
              {"plain_text":"Java","annotations":{"bold":true}},
              {"plain_text":" e "},
              {"plain_text":"documentação","href":"https://example.test/docs"},
              {"plain_text":" link inseguro","href":"javascript:alert(1)"}
            ]
            """);
        String markdown = NotionApiPageProvider.markdownRichText(content);
        assertThat(markdown).contains("**Java** e [documentação](<https://example.test/docs>)", "link inseguro")
                .doesNotContain("javascript:");
    }

    @Test
    void convertsTableAsOneBlockWithoutDroppingCells() throws Exception {
        var table = json.readTree("""
            {"table_width":2,"has_column_header":true}
            """);
        var first = json.readTree("""
            {"table_row":{"cells":[[{"plain_text":"Comando"}],[{"plain_text":"Descrição"}]]}}
            """);
        var last = json.readTree("""
            {"table_row":{"cells":[[{"plain_text":"git status"}],[{"plain_text":"A | B"}]]}}
            """);
        assertThat(NotionApiPageProvider.tableMarkdown(List.of(first, last), table))
                .isEqualTo("| Comando | Descrição |\n| --- | --- |\n| git status | A \\| B |");
        assertThatThrownBy(() -> NotionApiPageProvider.tableMarkdown(List.of(json.readTree("{\"table_row\":{\"cells\":[]}}")), table))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void calloutsAndCodePreserveContentAndUnsupportedBlocksAreVisible() throws Exception {
        JsonNode callout = json.readTree("""
            {"callout":{"rich_text":[{"plain_text":"Atenção\\nContinue."}]}}
            """);
        assertThat(NotionApiPageProvider.blockText(callout, "callout")).isEqualTo("> Atenção\n> Continue.");
        JsonNode code = json.readTree("""
            {"code":{"language":"python","rich_text":[{"plain_text":"    print(42)\\n# comentário"}]}}
            """);
        String rendered = NotionApiPageProvider.blockText(code, "code");
        assertThat(rendered).contains("    print(42)\n# comentário");
        assertThat(NotionApiPageProvider.blockText(json.readTree("{}"), "unsupported")).contains("não convertido");
    }
}
