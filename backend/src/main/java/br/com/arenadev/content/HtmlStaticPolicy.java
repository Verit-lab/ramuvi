package br.com.arenadev.content;

import org.commonmark.node.AbstractVisitor;
import org.commonmark.node.FencedCodeBlock;
import org.commonmark.parser.Parser;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Attribute;
import org.jsoup.nodes.Element;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Static HTML inside a fenced {@code ```html-static} block (v0.13.0 I7, ADR-0082).
 *
 * <p>Opt-in per block: raw HTML anywhere else stays ignored, so historical content is never
 * reinterpreted. Saving a body validates every block against this allowlist and refuses it with
 * an explanation (the teacher's text is never rewritten silently). The reader applies its own,
 * independent allowlist ({@code frontend/lib/html-static-policy.ts}) when rendering.</p>
 */
public final class HtmlStaticPolicy {
    public static final String FENCE_INFO = "html-static";
    static final int MAX_CHARS = 50_000;

    /** Element -> allowed attributes. No style, class, id, event handlers, links or headings. */
    static final Map<String, Set<String>> ALLOWED = Map.ofEntries(
            Map.entry("p", Set.of()), Map.entry("div", Set.of()), Map.entry("span", Set.of()),
            Map.entry("strong", Set.of()), Map.entry("em", Set.of()), Map.entry("b", Set.of()),
            Map.entry("i", Set.of()), Map.entry("u", Set.of()), Map.entry("s", Set.of()),
            Map.entry("br", Set.of()), Map.entry("hr", Set.of()), Map.entry("small", Set.of()),
            Map.entry("mark", Set.of()), Map.entry("code", Set.of()), Map.entry("pre", Set.of()),
            Map.entry("sup", Set.of()), Map.entry("sub", Set.of()), Map.entry("blockquote", Set.of()),
            Map.entry("ul", Set.of()), Map.entry("ol", Set.of("start")), Map.entry("li", Set.of()),
            Map.entry("dl", Set.of()), Map.entry("dt", Set.of()), Map.entry("dd", Set.of()),
            Map.entry("table", Set.of()), Map.entry("caption", Set.of()), Map.entry("thead", Set.of()),
            Map.entry("tbody", Set.of()), Map.entry("tfoot", Set.of()), Map.entry("tr", Set.of()),
            Map.entry("th", Set.of("colspan", "rowspan", "scope")), Map.entry("td", Set.of("colspan", "rowspan")),
            Map.entry("figure", Set.of()), Map.entry("figcaption", Set.of()),
            Map.entry("details", Set.of("open")), Map.entry("summary", Set.of()),
            Map.entry("abbr", Set.of("title")), Map.entry("img", Set.of("src", "alt")));

    private static final Pattern SPAN = Pattern.compile("[1-9][0-9]?|100");
    private static final Pattern START = Pattern.compile("-?[0-9]{1,6}");
    private static final Pattern ASSET_SRC = Pattern.compile(
            "ramuvi-asset:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})");
    private static final Set<String> SCOPES = Set.of("row", "col", "rowgroup", "colgroup");
    private static final Parser MARKDOWN = Parser.builder().build();

    private HtmlStaticPolicy() {
    }

    /** Contents of every {@code ```html-static} block, found exactly as the reader finds them. */
    public static List<String> blocks(String markdown) {
        List<String> found = new ArrayList<>();
        if (markdown == null || markdown.isBlank()) return found;
        AbstractVisitor collector = new AbstractVisitor() {
            @Override
            public void visit(FencedCodeBlock block) {
                String info = block.getInfo() == null ? "" : block.getInfo().trim().split("\\s+")[0];
                if (FENCE_INFO.equals(info)) found.add(block.getLiteral());
            }
        };
        for (String segment : NotionAsides.segments(markdown)) MARKDOWN.parse(segment).accept(collector);
        return found;
    }

    /** Human-readable list of what the allowlist does not accept (empty when valid). */
    public static List<String> violations(String html) {
        Set<String> problems = new LinkedHashSet<>();
        if (html.length() > MAX_CHARS) problems.add("bloco maior que " + MAX_CHARS + " caracteres");
        for (Element element : Jsoup.parseBodyFragment(html).body().getAllElements()) {
            if (element.tagName().equals("body")) continue;
            String tag = element.tagName().toLowerCase(Locale.ROOT);
            Set<String> allowed = ALLOWED.get(tag);
            if (allowed == null) {
                problems.add("elemento <" + tag + ">");
                continue;
            }
            for (Attribute attribute : element.attributes()) {
                String name = attribute.getKey().toLowerCase(Locale.ROOT);
                if (!allowed.contains(name) || !validValue(tag, name, attribute.getValue())) {
                    problems.add("atributo " + name + " em <" + tag + ">");
                }
            }
            if (tag.equals("img") && !element.hasAttr("src")) problems.add("imagem sem src gerenciado");
        }
        return List.copyOf(problems);
    }

    static boolean validValue(String tag, String name, String value) {
        String trimmed = value.trim();
        return switch (name) {
            case "colspan", "rowspan" -> SPAN.matcher(trimmed).matches();
            case "start" -> START.matcher(trimmed).matches();
            case "scope" -> SCOPES.contains(trimmed.toLowerCase(Locale.ROOT));
            case "open" -> trimmed.isEmpty() || trimmed.equalsIgnoreCase("open");
            case "src" -> tag.equals("img") && ASSET_SRC.matcher(trimmed).matches();
            case "alt", "title" -> trimmed.length() <= 300;
            default -> false;
        };
    }

    /** Refuses a body whose static HTML blocks are outside the allowlist. */
    public static void requireValid(String markdown) {
        for (String block : blocks(markdown)) {
            List<String> problems = violations(block);
            if (!problems.isEmpty()) {
                throw new IllegalArgumentException("O bloco html-static contém itens não permitidos: "
                        + String.join(", ", problems) + ". Remova-os e salve novamente.");
            }
        }
    }

    /** Managed images referenced by {@code <img src="ramuvi-asset:…">} inside a block. */
    static Set<UUID> assetReferences(String html) {
        Set<UUID> found = new LinkedHashSet<>();
        for (Element image : Jsoup.parseBodyFragment(html).select("img[src]")) {
            var match = ASSET_SRC.matcher(image.attr("src").trim());
            if (match.matches()) found.add(UUID.fromString(match.group(1)));
        }
        return found;
    }
}
