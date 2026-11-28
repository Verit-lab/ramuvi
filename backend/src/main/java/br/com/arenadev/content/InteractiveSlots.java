package br.com.arenadev.content;

import org.commonmark.node.AbstractVisitor;
import org.commonmark.node.Document;
import org.commonmark.node.FencedCodeBlock;
import org.commonmark.parser.Parser;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/** Reserved opt-in fence, not a URL, HTML, or an authorization token. */
public final class InteractiveSlots {
    public static final String FENCE = "ramuvi-interactive";
    public static final int MAX_SLOTS = 8;
    private static final Pattern ID = Pattern.compile("[a-z][a-z0-9_]{0,31}");
    private static final Set<String> RESERVED = Set.of("constructor", "prototype", "__proto__");
    private static final Parser PARSER = Parser.builder().build();
    private InteractiveSlots() {}

    public static boolean validSlot(String value) {
        return value != null && ID.matcher(value).matches() && !RESERVED.contains(value);
    }

    /** Only real Markdown blocks other than reserved slots count as offline reading. */
    public static boolean hasReadableContent(String body) {
        extract(body); // malformed or nested slots fail closed
        if (body == null || body.isBlank()) return false;
        for (String segment : NotionAsides.segments(body)) {
            for (var node = PARSER.parse(segment).getFirstChild(); node != null; node = node.getNext()) {
                if (node instanceof FencedCodeBlock block && FENCE.equals(block.getInfo())) continue;
                return true;
            }
        }
        return false;
    }

    /** Same Notion segment boundary as the canonical reader. Code examples remain inert. */
    public static List<String> extract(String body) {
        if (body == null || body.isBlank()) return List.of();
        List<String> slots = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        var collector = new AbstractVisitor() {
            @Override public void visit(FencedCodeBlock block) {
                String info = block.getInfo() == null ? "" : block.getInfo().strip();
                if (!info.split("\\s+", 2)[0].equals(FENCE)) return;
                String slot = block.getLiteral().strip();
                if (!info.equals(FENCE) || !(block.getParent() instanceof Document)
                        || !validSlot(slot) || !seen.add(slot) || slots.size() >= MAX_SLOTS)
                    throw new IllegalArgumentException("Bloco interativo inválido, repetido ou acima do limite de oito por etapa.");
                slots.add(slot);
            }
        };
        for (String segment : NotionAsides.segments(body)) PARSER.parse(segment).accept(collector);
        return List.copyOf(slots);
    }
}
