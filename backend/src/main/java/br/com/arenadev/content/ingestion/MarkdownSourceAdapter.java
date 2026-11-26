package br.com.arenadev.content.ingestion;

import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class MarkdownSourceAdapter implements ContentSourceAdapter {
    private static final Pattern NOTION_TOGGLE = Pattern.compile("^<toggle\\s+heading=\"h([1-4])\"[^>]*>\\s*$");
    private static final Pattern FENCE = Pattern.compile("^(`{3,}|~{3,})");
    private static final Pattern ASIDE_OPEN = Pattern.compile("^\\s{0,3}<aside(?:\\s+[^>]*)?>", Pattern.CASE_INSENSITIVE);
    private static final Pattern ASIDE_CLOSE = Pattern.compile("</aside>\\s*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern NOTION_TOGGLE_CLOSE = Pattern.compile("^</toggle>\\s*$");
    @Override
    public boolean supports(ContentIngestionSource source) { return source == ContentIngestionSource.MARKDOWN; }

    @Override
    public NormalizedDocument normalize(ContentIngestionService.PreviewRequest request) {
        String markdown = flattenNotionToggles(requireContent(request.content()));
        List<NormalizedDocument.Block> blocks = new ArrayList<>();
        String documentTitle = null;
        String fence = null;
        boolean inAside = false;
        StringBuilder content = new StringBuilder();
        for (String raw : markdown.replace("\r\n", "\n").replace('\r', '\n').split("\n", -1)) {
            String line = raw;
            String trimmed = line.stripLeading();
            // v0.13.1: ``` and ~~~ fences (closing marker of the same kind and width) and Notion
            // <aside> callouts are never split by a heading-like line inside them.
            // Matched on the trimmed line: fences nested in list items stay fences (review F1).
            Matcher marker = FENCE.matcher(trimmed);
            if (marker.find()) {
                String found = marker.group(1);
                if (fence == null) fence = found;
                else if (found.charAt(0) == fence.charAt(0) && found.length() >= fence.length()
                        && trimmed.substring(marker.end()).isBlank()) fence = null;
                content.append(line).append('\n');
                continue;
            }
            if (fence == null && !inAside && ASIDE_OPEN.matcher(line).find() && !ASIDE_CLOSE.matcher(line).find()) inAside = true;
            else if (fence == null && inAside && ASIDE_CLOSE.matcher(line).find()) inAside = false;
            int level = fence != null || inAside || line.startsWith("    ") || line.startsWith("\t") ? 0 : headingLevel(trimmed);
            if (level > 0 && !trimmed.substring(level + 1).isBlank()) {
                flush(content, blocks);
                String text = trimmed.substring(level + 1).trim().replace("\\|", "|");
                if (level == 1 && documentTitle == null && blocks.isEmpty()) documentTitle = text;
                else blocks.add(new NormalizedDocument.Heading(level, text));
            } else content.append(line).append('\n');
        }
        flush(content, blocks);
        return new NormalizedDocument(
                clean(request.title()) != null ? clean(request.title()) : documentTitle,
                blocks,
                new NormalizedDocument.Provenance(ContentIngestionSource.MARKDOWN, clean(request.sourceLabel()), clean(request.sourceUrl()), null, "MARKDOWN"),
                Map.of("mappingProfile", "MARKDOWN_H2_H3")
        );
    }


    /**
     * Flatten native Notion heading toggles into readable Markdown. A toggle
     * nested under a stage is part of that stage, not a new stage.
     * Plain Markdown is kept untouched.
     */
    static String flattenNotionToggles(String markdown) {
        if (!markdown.contains("<toggle heading=")) return markdown;
        String[] lines = markdown.replace("\r\n", "\n").replace('\r', '\n').split("\n", -1);
        StringBuilder flattened = new StringBuilder(markdown.length());
        Deque<String> hierarchy = new ArrayDeque<>();
        String code = null;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            String trimmed = line.trim();
            Matcher fence = FENCE.matcher(trimmed);
            if (fence.find()) {
                String marker = fence.group(1);
                if (code == null) code = marker;
                else if (marker.charAt(0) == code.charAt(0) && marker.length() >= code.length()
                        && trimmed.substring(fence.end()).isBlank()) code = null;
                flattened.append(line).append('\n');
                continue;
            }
            if (code == null) {
                Matcher opening = NOTION_TOGGLE.matcher(trimmed);
                if (opening.matches()) {
                    int next = i + 1;
                    while (next < lines.length && lines[next].isBlank()) next++;
                    if (next < lines.length && !lines[next].trim().startsWith("<")) {
                        String title = lines[next].trim();
                        boolean insideModule = hierarchy.contains("module");
                        boolean insideStage = hierarchy.contains("stage");
                        int level = Integer.parseInt(opening.group(1));
                        String role = insideStage ? "detail" : insideModule ? "stage"
                                : level == 2 ? "module" : "detail";
                        hierarchy.push(role);
                        int heading = role.equals("module") ? 2 : role.equals("stage") ? 3 : 4;
                        flattened.append("#".repeat(heading)).append(' ').append(title).append("\n\n");
                        i = next;
                        continue;
                    }
                    hierarchy.push("detail");
                    continue;
                }
                if (NOTION_TOGGLE_CLOSE.matcher(trimmed).matches()) {
                    if (!hierarchy.isEmpty()) hierarchy.pop();
                    continue;
                }
                if (hierarchy.contains("stage")) {
                    int heading = headingLevel(trimmed);
                    if (heading > 0 && heading <= 3) {
                        flattened.append("#### ").append(trimmed.substring(heading + 1)).append('\n');
                        continue;
                    }
                }
            }
            flattened.append(line).append('\n');
        }
        return flattened.toString();
    }

    private static int headingLevel(String line) {
        int count = 0;
        while (count < line.length() && count < 6 && line.charAt(count) == '#') count++;
        return count > 0 && count < line.length() && (line.charAt(count) == ' ' || line.charAt(count) == '\t') ? count : 0;
    }
    private static void flush(StringBuilder value, List<NormalizedDocument.Block> blocks) {
        String text = value.toString().replaceFirst("\\n+$", "");
        if (!text.isBlank()) blocks.add(new NormalizedDocument.Content(text));
        value.setLength(0);
    }
    private static String requireContent(String value) {
        String content = clean(value);
        if (content == null) throw new IllegalArgumentException("Forneça o conteúdo a ser analisado.");
        ContentIngestionLimits.requireWithinAnalysisLimit(content);
        return content;
    }
    private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }
}
