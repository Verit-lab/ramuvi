package br.com.arenadev.content;

import org.commonmark.ext.gfm.strikethrough.StrikethroughExtension;
import org.commonmark.node.AbstractVisitor;
import org.commonmark.node.Code;
import org.commonmark.node.HardLineBreak;
import org.commonmark.node.Heading;
import org.commonmark.node.HtmlInline;
import org.commonmark.node.Image;
import org.commonmark.node.SoftLineBreak;
import org.commonmark.node.Text;
import org.commonmark.parser.Parser;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Deterministic content canonicalizer for the Library.
 *
 * <p>Structured input is parsed without AI. The same normalized input produces the same
 * hash and outline, which makes derived projections (Structure/Map) safe to rebuild.</p>
 */
@Component
public class ContentCanonicalizer {
    public static final String PARSER_VERSION = "arena-outline-v2";
    /** Anchors are validated as {@code [a-z0-9]+(-[a-z0-9]+)*} up to 220 characters downstream. */
    static final int MAX_BASE_ANCHOR = 200;
    private static final Parser MARKDOWN = Parser.builder()
            .extensions(List.of(StrikethroughExtension.create()))
            .build();

    public CanonicalDocument canonicalize(
            String title,
            String body,
            LearningResourceFormat format,
            String sourceUrl,
            String subject,
            List<String> tags,
            String language
    ) {
        LearningResourceFormat safeFormat = format == null ? LearningResourceFormat.MARKDOWN : format;
        String canonicalBody = canonicalBody(body);
        List<String> normalizedTags = normalizeTags(tags);
        String normalizedSubject = clean(subject);
        String normalizedLanguage = clean(language);
        String hashMaterial = safeFormat == LearningResourceFormat.LINK
                ? "LINK\n" + Objects.toString(clean(sourceUrl), "")
                : safeFormat.name() + "\n" + Objects.toString(canonicalBody, "");
        List<CanonicalDocument.Section> sections = safeFormat == LearningResourceFormat.MARKDOWN
                ? parseMarkdownOutline(canonicalBody)
                : List.of();

        return new CanonicalDocument(
                clean(title),
                canonicalBody,
                safeFormat,
                normalizedSubject,
                normalizedTags,
                normalizedLanguage,
                sha256(hashMaterial),
                PARSER_VERSION,
                sections
        );
    }

    public List<String> normalizeTags(List<String> tags) {
        if (tags == null || tags.isEmpty()) return List.of();
        Set<String> seen = new LinkedHashSet<>();
        Map<String, String> values = new LinkedHashMap<>();
        for (String raw : tags) {
            String value = clean(raw);
            if (value == null) continue;
            if (value.length() > 80) value = value.substring(0, 80).trim();
            String key = value.toLowerCase(Locale.ROOT);
            if (seen.add(key)) values.put(key, value);
            if (values.size() >= 20) break;
        }
        return List.copyOf(values.values());
    }

    private List<CanonicalDocument.Section> parseMarkdownOutline(String markdown) {
        if (markdown == null || markdown.isBlank()) return List.of();

        List<Node> roots = new ArrayList<>();
        ArrayDeque<Node> stack = new ArrayDeque<>();
        AnchorAllocator anchors = new AnchorAllocator();

        for (Heading found : headings(markdown)) {
            int level = found.getLevel();
            String heading = plainText(found);
            if (heading.isEmpty()) continue;

            while (!stack.isEmpty() && stack.peekLast().level >= level) {
                stack.removeLast();
            }

            List<String> path = new ArrayList<>();
            for (Node parent : stack) path.add(parent.title);
            path.add(heading);

            Node node = new Node(level, heading, anchors.next(slug(heading)), List.copyOf(path));
            if (stack.isEmpty()) roots.add(node);
            else stack.peekLast().children.add(node);
            stack.addLast(node);
        }

        return roots.stream().map(Node::freeze).toList();
    }

    /**
     * Headings in reading order, found exactly as the reader finds them: each Notion
     * {@code <aside>} segment is an independent CommonMark document (ADR-0080).
     */
    static List<Heading> headings(String markdown) {
        List<Heading> found = new ArrayList<>();
        AbstractVisitor collector = new AbstractVisitor() {
            @Override
            public void visit(Heading heading) {
                found.add(heading);
            }
        };
        for (String segment : NotionAsides.segments(markdown)) {
            MARKDOWN.parse(segment).accept(collector);
        }
        return found;
    }

    public static final String ASSET_SCHEME = "ramuvi-asset:";
    /** Canonical UUID only (UUID.fromString alone accepts forms like 1-1-1-1-1). */
    private static final java.util.regex.Pattern STRICT_ASSET = java.util.regex.Pattern.compile(
            "ramuvi-asset:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    /**
     * Media ids referenced as images ({@code ![alt](ramuvi-asset:<uuid>)}) in reading order.
     * Text in code blocks/spans, links and malformed ids are not references (ADR-0081).
     */
    public static Set<UUID> assetReferences(String markdown) {
        Set<UUID> found = new LinkedHashSet<>();
        if (markdown == null || markdown.isBlank()) return found;
        AbstractVisitor collector = new AbstractVisitor() {
            @Override
            public void visit(Image image) {
                String destination = image.getDestination();
                if (destination != null && STRICT_ASSET.matcher(destination).matches()) {
                    try {
                        found.add(UUID.fromString(destination.substring(ASSET_SCHEME.length())));
                    } catch (IllegalArgumentException malformed) {
                        // Not a reference: the reader will not render it either.
                    }
                }
                visitChildren(image);
            }

            @Override
            public void visit(org.commonmark.node.FencedCodeBlock block) {
                // ADR-0082: images inside an opt-in static HTML block are references too.
                String info = block.getInfo() == null ? "" : block.getInfo().trim().split("\\s+")[0];
                if (HtmlStaticPolicy.FENCE_INFO.equals(info)) found.addAll(HtmlStaticPolicy.assetReferences(block.getLiteral()));
            }
        };
        for (String segment : NotionAsides.segments(markdown)) {
            MARKDOWN.parse(segment).accept(collector);
        }
        return found;
    }

    /** Text the reader displays: no markup, link targets, raw HTML or image alt text. */
    static String plainText(org.commonmark.node.Node heading) {
        StringBuilder text = new StringBuilder();
        appendText(heading, text);
        return text.toString().replaceAll("(?U)\\s+", " ").strip();
    }

    private static void appendText(org.commonmark.node.Node parent, StringBuilder text) {
        for (org.commonmark.node.Node child = parent.getFirstChild(); child != null; child = child.getNext()) {
            if (child instanceof Text value) text.append(value.getLiteral());
            else if (child instanceof Code code) text.append(code.getLiteral());
            else if (child instanceof SoftLineBreak || child instanceof HardLineBreak) text.append(' ');
            else if (!(child instanceof Image) && !(child instanceof HtmlInline)) appendText(child, text);
        }
    }

    private static String canonicalBody(String value) {
        if (value == null) return null;
        String normalized = value.replace("\r\n", "\n").replace('\r', '\n').strip();
        return normalized.isBlank() ? null : normalized;
    }

    private static String slug(String value) {
        String normalized = Normalizer.normalize(value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        if (normalized.length() > MAX_BASE_ANCHOR) {
            normalized = normalized.substring(0, MAX_BASE_ANCHOR).replaceAll("-+$", "");
        }
        return normalized.isBlank() ? "secao" : normalized;
    }

    private static String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception error) {
            throw new IllegalStateException("Não foi possível calcular o hash do conteúdo.", error);
        }
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /** Repeated anchors get -2, -3, … and a suffix never collides with an emitted anchor. */
    private static final class AnchorAllocator {
        private final Set<String> used = new LinkedHashSet<>();
        private final Map<String, Integer> next = new LinkedHashMap<>();

        String next(String base) {
            String anchor = base;
            int occurrence = next.getOrDefault(base, 1);
            while (used.contains(anchor)) {
                occurrence++;
                anchor = base + "-" + occurrence;
            }
            next.put(base, occurrence);
            used.add(anchor);
            return anchor;
        }
    }

    private static final class Node {
        private final int level;
        private final String title;
        private final String anchor;
        private final List<String> path;
        private final List<Node> children = new ArrayList<>();

        private Node(int level, String title, String anchor, List<String> path) {
            this.level = level;
            this.title = title;
            this.anchor = anchor;
            this.path = path;
        }

        private CanonicalDocument.Section freeze() {
            return new CanonicalDocument.Section(
                    level,
                    title,
                    anchor,
                    path,
                    children.stream().map(Node::freeze).toList()
            );
        }
    }
}
