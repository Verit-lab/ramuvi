package br.com.arenadev.content.ingestion;

import br.com.arenadev.integration.application.port.IntegrationCredentialStore;
import br.com.arenadev.integration.domain.IntegrationConnectionStatus;
import br.com.arenadev.integration.domain.LearningPlatformProvider;
import br.com.arenadev.integration.persistence.IntegrationConnectionRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.HashSet;
import java.util.Set;
import java.util.Collections;

@Service
public class NotionApiPageProvider implements NotionPageProvider {
    private static final int MAX_BLOCKS = 10_000;
    private final String fallbackToken;
    private final IntegrationConnectionRepository connections;
    private final IntegrationCredentialStore credentials;
    private final String apiVersion;
    private final RestClient client;
    private final JsonMapper json;

    public NotionApiPageProvider(
            @Value("${app.integrations.notion.token:}") String token,
            IntegrationConnectionRepository connections,
            IntegrationCredentialStore credentials,
            @Value("${app.integrations.notion.api-version:2022-06-28}") String apiVersion,
            @Value("${app.integrations.notion.base-url:https://api.notion.com/v1}") String baseUrl,
            JsonMapper json
    ) {
        this.fallbackToken = token == null ? "" : token.trim();
        this.connections = connections;
        this.credentials = credentials;
        this.apiVersion = apiVersion == null || apiVersion.isBlank() ? "2022-06-28" : apiVersion.trim();
        this.client = RestClient.builder().baseUrl(baseUrl == null || baseUrl.isBlank() ? "https://api.notion.com/v1" : baseUrl.trim().replaceAll("/+$", "")).build();
        this.json = json;
    }

    @Override public boolean isConfigured() {
        if (!fallbackToken.isBlank()) return true;
        return connections.findByProviderAndStatus(LearningPlatformProvider.NOTION, IntegrationConnectionStatus.ACTIVE).stream()
                .anyMatch(connection -> credentials.read(connection.getId())
                    .filter(material -> material.accessToken() != null && !material.accessToken().isBlank()).isPresent());
    }

    private String accessToken() {
        var active = connections.findByProviderAndStatus(LearningPlatformProvider.NOTION, IntegrationConnectionStatus.ACTIVE);
        for (var connection : active) {
            var material = credentials.read(connection.getId());
            if (material.isPresent() && material.get().accessToken() != null && !material.get().accessToken().isBlank()) return material.get().accessToken();
        }
        if (!fallbackToken.isBlank()) return fallbackToken;
        throw new IllegalStateException("Nenhuma conexão OAuth ativa do Notion está disponível.");
    }

    @Override
    public NotionPageSnapshot fetch(String pageId) {
        if (!isConfigured()) throw new IllegalStateException("Integração do Notion não configurada.");
        if (pageId == null || !pageId.matches("(?i)[0-9a-f-]{32,36}")) throw new IllegalArgumentException("Não foi possível identificar a página do Notion pela URL.");
        try {
            String token = accessToken();
            JsonNode page = get("/pages/" + pageId, token);
            String title = pageTitle(page);
            List<NotionBlock> blocks = new ArrayList<>();
            collectChildren(pageId, blocks, 0, token, new int[]{0}, new HashSet<>());
            long chars = blocks.stream().mapToLong(block -> block.text() == null ? 0 : block.text().length() + 8L).sum();
            if (chars > ContentIngestionLimits.MAX_ANALYSIS_CHARACTERS) throw new IllegalArgumentException(ContentIngestionLimits.tooLongMessage(chars));
            return new NotionPageSnapshot(pageId, title, blocks);
        } catch (RestClientResponseException error) {
            if (error.getStatusCode().value() == 401 || error.getStatusCode().value() == 403 || error.getStatusCode().value() == 404) {
                throw new IllegalArgumentException("A página não está acessível pela integração do Notion. Compartilhe a página com a integração configurada.", error);
            }
            if (error.getStatusCode().value() == 429) throw new IllegalArgumentException("O Notion limitou temporariamente as consultas. Tente novamente ou cole o Markdown exportado.", error);
            throw new IllegalStateException("Falha ao consultar a API do Notion (HTTP " + error.getStatusCode().value() + ").", error);
        }
    }

    private void collectChildren(String blockId, List<NotionBlock> out, int depth, String token, int[] count, Set<String> ancestors) {
        if (depth > 32 || !ancestors.add(blockId)) throw new IllegalArgumentException("A página do Notion contém uma estrutura circular ou profunda demais. Importe uma parte da página.");
        for (JsonNode block : children(blockId, token, count)) {
            String id = text(block, "id");
            String type = textOrEmpty(block, "type");
            int headingLevel = switch (type) {
                case "heading_1" -> 1; case "heading_2" -> 2; case "heading_3" -> 3; case "heading_4" -> 4; default -> 0;
            };
            if (type.equals("table")) {
                String table = tableMarkdown(children(id, token, count), block.path("table"));
                if (!table.isBlank()) out.add(new NotionBlock(id, type, 0, table));
                continue;
            }
            NotionPageProvider.NotionMedia media = blockMedia(block, type);
            String value = media == null ? blockText(block, type) : null;
            if (media != null) out.add(new NotionBlock(id, type, 0, null, media));
            else if (value != null && !value.isBlank()) out.add(new NotionBlock(id, type, headingLevel, value));
            if (block.path("has_children").asBoolean(false) && id != null
                    && !Set.of("child_page", "child_database", "link_to_page").contains(type))
                collectChildren(id, out, depth + 1, token, count, ancestors);
        }
        ancestors.remove(blockId);
    }

    private List<JsonNode> children(String blockId, String token, int[] count) {
        if (blockId == null || !blockId.matches("(?i)[0-9a-f-]{32,36}"))
            throw new IllegalArgumentException("Identificador de bloco inválido na resposta do Notion.");
        List<JsonNode> blocks = new ArrayList<>();
        Set<String> cursors = new HashSet<>();
        String cursor = null;
        do {
            String path = "/blocks/" + blockId + "/children?page_size=100"
                    + (cursor == null ? "" : "&start_cursor=" + java.net.URLEncoder.encode(cursor, java.nio.charset.StandardCharsets.UTF_8));
            JsonNode response = get(path, token);
            JsonNode results = response.get("results");
            if (results == null || !results.isArray()) throw new IllegalStateException("Resposta de blocos inválida do Notion.");
            for (JsonNode block : results) {
                if (++count[0] > MAX_BLOCKS) throw new IllegalArgumentException("A página excede 10.000 blocos. Divida o material para importar sem perda.");
                blocks.add(block);
            }
            if (!response.path("has_more").asBoolean(false)) break;
            cursor = text(response, "next_cursor");
            if (cursor == null || cursor.isBlank() || !cursors.add(cursor))
                throw new IllegalStateException("Paginação incompleta do Notion. Nenhum snapshot parcial foi importado.");
        } while (true);
        return blocks;
    }

    private JsonNode get(String path, String token) {
        String body = client.get().uri(path).header("Authorization", "Bearer " + token).header("Notion-Version", apiVersion).retrieve().body(String.class);
        try { return json.readTree(body == null ? "{}" : body); }
        catch (Exception error) { throw new IllegalStateException("Resposta inválida da API do Notion.", error); }
    }

    static String tableMarkdown(List<JsonNode> rows, JsonNode table) {
        int width = table.path("table_width").asInt(0);
        if (width < 1 || width > 100) throw new IllegalArgumentException("Tabela do Notion com largura inválida.");
        List<String> lines = new ArrayList<>();
        if (!table.path("has_column_header").asBoolean(false)) {
            lines.add("| " + String.join(" | ", Collections.nCopies(width, " ")) + " |");
            lines.add("| " + String.join(" | ", Collections.nCopies(width, "---")) + " |");
        }
        for (JsonNode row : rows) {
            JsonNode cells = row.path("table_row").path("cells");
            if (!cells.isArray() || cells.size() != width)
                throw new IllegalArgumentException("Tabela do Notion com estrutura incompleta. Revise a página ou exporte Markdown.");
            List<String> values = new ArrayList<>();
            for (JsonNode cell : cells) values.add(markdownRichText(cell).replace("|", "\\|").replace("\r", "").replace("\n", " "));
            lines.add("| " + String.join(" | ", values) + " |");
            if (lines.size() == 1) lines.add("| " + String.join(" | ", Collections.nCopies(width, "---")) + " |");
        }
        return String.join("\n", lines);
    }

    private String pageTitle(JsonNode page) {
        JsonNode properties = page.get("properties");
        if (properties != null && properties.isObject()) {
            var iterator = properties.properties().iterator();
            while (iterator.hasNext()) {
                JsonNode property = iterator.next().getValue();
                if ("title".equals(text(property, "type"))) {
                    String value = plainRichText(property.get("title")).strip();
                    if (!value.isBlank()) return value;
                }
            }
        }
        return null;
    }

    static String blockText(JsonNode block, String type) {
        if (type == null) return null;
        JsonNode payload = block.path(type);
        String plain = plainRichText(payload.get("rich_text"));
        String rich = markdownRichText(payload.get("rich_text"));
        return switch (type) {
            case "heading_1", "heading_2", "heading_3", "heading_4" -> plain.strip();
            case "bulleted_list_item" -> "- " + rich;
            case "numbered_list_item" -> "1. " + rich;
            case "to_do" -> (payload.path("checked").asBoolean(false) ? "- [x] " : "- [ ] ") + rich;
            case "quote", "callout" -> "> " + rich.replace("\n", "\n> ");
            case "toggle" -> "**" + rich + "**";
            case "divider" -> "---";
            case "code" -> codeFence(plain, textOrEmpty(payload, "language"));
            case "equation" -> "$$" + textOrEmpty(payload, "expression") + "$$";
            case "bookmark", "link_preview" -> safeHttpLink(textOrEmpty(payload, "url"), rich.isBlank() ? "Referência" : rich);
            case "child_page", "child_database" -> "> " + (type.equals("child_page") ? "Subpágina" : "Base de dados") + " do Notion: " + textOrEmpty(payload, "title") + " (importe separadamente).";
            case "column", "column_list", "synced_block", "table_of_contents", "breadcrumb" -> rich;
            case "paragraph" -> rich;
            default -> rich.isBlank() ? "> Bloco do Notion não convertido (" + type.replaceAll("[^a-z0-9_]", "") + "). Revise a fonte." : rich;
        };
    }

    private static String codeFence(String code, String language) {
        int longest = 2;
        var matcher = java.util.regex.Pattern.compile("`+").matcher(code);
        while (matcher.find()) longest = Math.max(longest, matcher.group().length());
        String fence = "`".repeat(longest + 1);
        return fence + language.replaceAll("[^a-zA-Z0-9_+-]", "") + "\n" + code + "\n" + fence;
    }

    private static String safeHttpLink(String url, String label) {
        try {
            var uri = java.net.URI.create(url);
            if (uri.getHost() != null && uri.getUserInfo() == null
                    && ("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme())))
                return "[" + label + "](<" + uri.toASCIIString().replace(">", "%3E").replace("<", "%3C") + ">)";
        } catch (IllegalArgumentException ignored) { }
        return label;
    }

    private static String plainRichText(JsonNode array) {
        if (array == null || !array.isArray()) return "";
        StringBuilder out = new StringBuilder();
        for (JsonNode item : array) out.append(textOrEmpty(item, "plain_text"));
        return out.toString();
    }

    static String markdownRichText(JsonNode array) {
        if (array == null || !array.isArray()) return "";
        StringBuilder out = new StringBuilder();
        for (JsonNode item : array) {
            String raw = textOrEmpty(item, "plain_text");
            if (raw.isEmpty()) continue;
            JsonNode annotations = item.path("annotations");
            String value = raw.replace("\\", "\\\\").replace("*", "\\*").replace("_", "\\_")
                    .replace("[", "\\[").replace("]", "\\]").replace("<", "&lt;").replace(">", "&gt;");
            if (annotations.path("code").asBoolean(false) && !raw.contains("`") && !raw.contains("\n")) value = "`" + raw + "`";
            else {
                if (annotations.path("bold").asBoolean(false)) value = "**" + value + "**";
                if (annotations.path("italic").asBoolean(false)) value = "*" + value + "*";
                if (annotations.path("strikethrough").asBoolean(false)) value = "~~" + value + "~~";
            }
            String href = text(item, "href");
            if (href != null) value = safeHttpLink(href, value);
            out.append(value);
        }
        return out.toString();
    }

    /** Media blocks are reported, never silently dropped (v0.13.0 I4). */
    private NotionPageProvider.NotionMedia blockMedia(JsonNode block, String type) {
        if (type == null) return null;
        boolean image = type.equals("image");
        if (!image && !java.util.Set.of("file", "pdf", "video", "audio", "embed").contains(type)) return null;
        JsonNode payload = block.path(type);
        String caption = plainRichText(payload.get("caption")).strip();
        if (!image) {
            return new NotionPageProvider.NotionMedia(NotionPageProvider.NotionMedia.Kind.UNSUPPORTED, null,
                    caption.isBlank() ? type : caption);
        }
        String hosting = textOrEmpty(payload, "type");
        String url = text(payload.path(hosting), "url");
        var kind = "file".equals(hosting) ? NotionPageProvider.NotionMedia.Kind.NOTION_FILE
                : NotionPageProvider.NotionMedia.Kind.EXTERNAL;
        return new NotionPageProvider.NotionMedia(kind, url, caption);
    }

    private static String text(JsonNode node, String field) { JsonNode value = node == null ? null : node.get(field); return value == null || value.isNull() ? null : value.asText(); }
    private static String textOrEmpty(JsonNode node, String field) { String value = text(node, field); return value == null ? "" : value; }
}
