package br.com.arenadev.content;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Splits a body at the block-level {@code <aside>} wrappers emitted by Notion's Markdown
 * export, exactly as the reader does ({@code frontend/lib/notion-callout.ts}). The reader
 * renders each segment as an independent Markdown document, so the canonical outline must
 * parse the same segments in the same order (ADR-0080). Any change here must be mirrored
 * there; the shared outline parity fixtures cover both.
 */
final class NotionAsides {
    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CHARACTER_CLASS;
    private static final Pattern FENCE = Pattern.compile("^ {0,3}(`{3,}|~{3,})");
    private static final Pattern OPEN = Pattern.compile("^\\s{0,3}<aside(?:\\s+[^>]*)?>\\s*(.*)$", FLAGS);
    private static final Pattern CLOSE = Pattern.compile("^(.*?)\\s*</aside>\\s*$", FLAGS);

    private NotionAsides() {
    }

    private record Fence(char marker, int width) {
    }

    static List<String> segments(String source) {
        List<String> result = new ArrayList<>();
        List<String> normal = new ArrayList<>();
        List<String> content = new ArrayList<>();
        boolean inAside = false;
        Fence outerFence = null;
        Fence asideFence = null;
        String originalOpen = "";

        for (String line : source.split("\\r?\\n", -1)) {
            if (!inAside) {
                if (outerFence != null) {
                    normal.add(line);
                    outerFence = toggleFence(line, outerFence);
                    continue;
                }
                Matcher open = OPEN.matcher(line);
                if (open.matches()) {
                    inAside = true;
                    content = new ArrayList<>();
                    String rest = open.group(1);
                    originalOpen = line.substring(0, line.length() - rest.length());
                    Matcher closing = CLOSE.matcher(rest);
                    if (closing.matches()) {
                        content.add(closing.group(1));
                        flush(result, normal);
                        normal = new ArrayList<>();
                        flush(result, content);
                        content = new ArrayList<>();
                        inAside = false;
                    } else if (!rest.isEmpty()) {
                        content.add(rest);
                        asideFence = toggleFence(rest, asideFence);
                    }
                    continue;
                }
                normal.add(line);
                outerFence = toggleFence(line, outerFence);
                continue;
            }

            // A closing tag inside a fenced code example belongs to that code, not the wrapper.
            if (asideFence == null) {
                Matcher closing = CLOSE.matcher(line);
                if (closing.matches()) {
                    if (!closing.group(1).isEmpty()) content.add(closing.group(1));
                    flush(result, normal);
                    normal = new ArrayList<>();
                    flush(result, content);
                    content = new ArrayList<>();
                    inAside = false;
                    continue;
                }
            }
            content.add(line);
            asideFence = toggleFence(line, asideFence);
        }

        if (inAside) {
            // Preserve malformed source rather than silently swallowing its contents.
            normal.add(originalOpen);
            normal.addAll(content);
        }
        flush(result, normal);
        return result;
    }

    private static Fence toggleFence(String line, Fence fence) {
        Matcher found = FENCE.matcher(line);
        if (!found.find()) return fence;
        String marker = found.group(1);
        if (fence == null) return new Fence(marker.charAt(0), marker.length());
        if (marker.charAt(0) == fence.marker() && marker.length() >= fence.width()
                && line.substring(found.end()).isBlank()) {
            return null;
        }
        return fence;
    }

    private static void flush(List<String> result, List<String> buffer) {
        String text = String.join("\n", buffer).strip();
        if (!text.isEmpty()) result.add(text);
    }
}
