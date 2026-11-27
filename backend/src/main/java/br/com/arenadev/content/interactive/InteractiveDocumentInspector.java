package br.com.arenadev.content.interactive;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Attribute;
import org.jsoup.nodes.Element;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Import-time compatibility inspection of a single UTF-8 HTML document.
 *
 * This is NOT a JavaScript sanitizer or a proof of runtime isolation. It never
 * executes code, requests URLs or rewrites the submitted bytes. A compatible
 * report is not permission to render the file outside the future sandbox.
 */
public final class InteractiveDocumentInspector {
    public static final int MAX_BYTES = 512 * 1024;
    private static final Set<String> BLOCKED_ELEMENTS = Set.of(
            "base", "iframe", "frame", "frameset", "object", "embed", "portal",
            "link", "form", "applet", "fencedframe");
    private static final Set<String> RESOURCE_ATTRIBUTES = Set.of(
            "src", "srcset", "imagesrcset", "imagesizes", "href", "xlink:href",
            "action", "formaction", "poster", "ping", "background", "data",
            "codebase", "archive", "srcdoc", "manifest", "longdesc");

    private InteractiveDocumentInspector() {}

    public record Report(String sha256, int sizeBytes, String title, int inlineScripts,
                         List<String> incompatibilities, List<String> warnings) {
        public Report {
            incompatibilities = List.copyOf(incompatibilities);
            warnings = List.copyOf(warnings);
        }

        public boolean compatible() {
            return incompatibilities.isEmpty();
        }
    }

    public static Report inspect(byte[] bytes) {
        if (bytes == null || bytes.length == 0)
            throw new IllegalArgumentException("Informe um documento HTML não vazio.");
        if (bytes.length > MAX_BYTES)
            throw new IllegalArgumentException("O HTML autocontido excede 512 KiB.");
        String html = decode(bytes);
        if (html.isBlank() || html.indexOf(0) >= 0)
            throw new IllegalArgumentException("O documento HTML está vazio ou contém bytes nulos.");

        var document = Jsoup.parse(html);
        var problems = new LinkedHashSet<String>();
        var warnings = new LinkedHashSet<String>();
        if (document.body().children().isEmpty() && document.body().text().isBlank())
            problems.add("O documento não possui conteúdo visível inicial.");
        int scripts = 0;
        for (Element element : document.getAllElements()) {
            String tag = element.normalName();
            if (BLOCKED_ELEMENTS.contains(tag)) problems.add("Elemento incompatível: " + tag);
            if (tag.equals("meta") && element.hasAttr("http-equiv"))
                problems.add("Metadado http-equiv não permitido.");
            if (tag.equals("script")) {
                if (element.hasAttr("src")) problems.add("Scripts externos não são aceitos.");
                else scripts++;
                if (element.attr("type").equalsIgnoreCase("module"))
                    problems.add("Módulos JavaScript não são aceitos no perfil inicial.");
            }
            if (tag.equals("input") && element.attr("type").equalsIgnoreCase("file"))
                problems.add("Seleção de arquivos não é aceita.");
            for (Attribute attribute : element.attributes()) {
                String name = attribute.getKey().toLowerCase(Locale.ROOT);
                if (RESOURCE_ATTRIBUTES.contains(name) && !allowedReference(tag, name, attribute.getValue()))
                    problems.add("Referência não autocontida: " + name + " em " + tag);
                if (name.startsWith("on"))
                    warnings.add("Eventos JavaScript inline dependem do perfil de execução.");
            }
        }
        if (scripts == 0)
            warnings.add("Nenhum script inline detectado; verifique se o material precisa de execução interativa.");
        warnings.add("O código não foi executado. Compatibilidade de importação não comprova segurança.");
        if (document.title().isBlank()) warnings.add("Informe um título antes de publicar.");
        return new Report(hash(bytes), bytes.length, document.title(), scripts,
                List.copyOf(problems), List.copyOf(warnings));
    }

    private static boolean allowedReference(String tag, String name, String value) {
        String trimmed = value.strip();
        if ((name.equals("href") || name.equals("xlink:href")) && trimmed.startsWith("#"))
            return true;
        // No SVG data documents, arbitrary data payloads, blob URLs, or srcset.
        return tag.equals("img") && name.equals("src")
                && trimmed.matches("(?i)data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+");
    }

    private static String decode(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            throw new IllegalArgumentException("O arquivo deve estar codificado em UTF-8.", e);
        }
    }

    private static String hash(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 indisponível.", e);
        }
    }
}
