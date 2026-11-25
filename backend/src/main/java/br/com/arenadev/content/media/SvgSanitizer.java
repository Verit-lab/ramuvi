package br.com.arenadev.content.media;

import org.springframework.stereotype.Component;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Allowlist SVG sanitizer (v0.13.0 I5, docs/v0.13.0/MEDIA_SECURITY.md §2).
 *
 * <p>Parses with a hardened XML parser (no DTD, no external entities, no XInclude, secure
 * processing) and rebuilds a document that keeps only static drawing elements and
 * presentation attributes. Scripts, foreignObject, style elements/attributes, event handlers,
 * animation, {@code use}/{@code symbol}, every {@code href} and any {@code url()} that is not a same-document
 * {@code #id} are dropped. Never regular expressions over markup. The output is additionally
 * only ever displayed through {@code <img src="blob:…">} and served with CSP {@code sandbox}.</p>
 */
@Component
public class SvgSanitizer {
    static final String SVG_NS = "http://www.w3.org/2000/svg";
    private static final long MAX_BYTES = 1024 * 1024;
    private static final int MAX_ELEMENTS = 5_000;
    private static final int MAX_DEPTH = 64;

    private static final Set<String> ELEMENTS = Set.of(
            // No <use>/<symbol>: recursive references enable exponential rendering (billion-laughs style).
            "svg", "g", "defs", "title", "desc",
            "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
            "text", "tspan", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "marker");

    private static final Set<String> ATTRIBUTES = Set.of(
            "id", "viewBox", "preserveAspectRatio", "width", "height", "x", "y", "x1", "y1", "x2", "y2",
            "cx", "cy", "r", "rx", "ry", "d", "points", "transform", "pathLength",
            "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
            "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity",
            "clip-path", "clip-rule", "mask", "color", "display", "visibility",
            "font-family", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline",
            "alignment-baseline", "letter-spacing", "dx", "dy", "rotate", "textLength", "lengthAdjust",
            "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy",
            "clipPathUnits", "maskUnits", "maskContentUnits",
            "marker-start", "marker-mid", "marker-end", "markerWidth", "markerHeight", "markerUnits", "refX", "refY",
            "orient", "version");

    private static final Pattern URL_FUNCTION = Pattern.compile("url\\s*\\(\\s*([^)]*)\\)", Pattern.CASE_INSENSITIVE);
    private static final Pattern LOCAL_REF = Pattern.compile("#[A-Za-z_][A-Za-z0-9_.:-]{0,120}");
    private static final Pattern NUMBER = Pattern.compile("\\s*([0-9]+(?:\\.[0-9]+)?)\\s*(px)?\\s*");

    public record Sanitized(byte[] bytes, Integer width, Integer height) {
    }

    /** True when the bytes look like an SVG document (decides the upload path, not its safety). */
    public static boolean looksLikeSvg(byte[] bytes) {
        int start = 0;
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) start = 3;
        String head = new String(bytes, start, Math.min(bytes.length - start, 1024), java.nio.charset.StandardCharsets.UTF_8)
                .stripLeading().toLowerCase(Locale.ROOT);
        return head.startsWith("<?xml") || head.startsWith("<svg") || head.startsWith("<!--");
    }

    public Sanitized sanitize(byte[] input) {
        if (input == null || input.length == 0) throw new IllegalArgumentException("Arquivo SVG vazio.");
        if (input.length > MAX_BYTES) throw new IllegalArgumentException("O SVG excede o limite de 1 MB.");
        Document source = parse(input);
        Element root = source.getDocumentElement();
        if (root == null || !"svg".equals(localName(root)) || !SVG_NS.equals(root.getNamespaceURI())) {
            throw new IllegalArgumentException("O arquivo não é um SVG válido.");
        }
        try {
            DocumentBuilderFactory factory = hardenedFactory();
            Document clean = factory.newDocumentBuilder().newDocument();
            int[] count = {0};
            Element cleanRoot = copy(root, clean, 0, count);
            cleanRoot.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns", SVG_NS);
            clean.appendChild(cleanRoot);
            Integer width = dimension(cleanRoot, "width", 0);
            Integer height = dimension(cleanRoot, "height", 1);
            // An SVG with only a viewBox has no intrinsic size and renders as a 0×0 <img>:
            // give it the viewBox size so every reader shows it.
            if (width != null && height != null) {
                cleanRoot.setAttribute("width", String.valueOf(width));
                cleanRoot.setAttribute("height", String.valueOf(height));
            }
            return new Sanitized(serialize(clean), width, height);
        } catch (IllegalArgumentException rejected) {
            throw rejected;
        } catch (Exception failure) {
            throw new IllegalArgumentException("Não foi possível processar o SVG.");
        }
    }

    private static Element copy(Element from, Document into, int depth, int[] count) {
        if (depth > MAX_DEPTH) throw new IllegalArgumentException("O SVG é profundo demais.");
        if (++count[0] > MAX_ELEMENTS) throw new IllegalArgumentException("O SVG tem elementos demais.");
        Element to = into.createElementNS(SVG_NS, localName(from));
        NamedNodeMap attributes = from.getAttributes();
        for (int i = 0; i < attributes.getLength(); i++) {
            Attr attribute = (Attr) attributes.item(i);
            String name = localName(attribute);
            String namespace = attribute.getNamespaceURI();
            String value = attribute.getValue();
            if (namespace != null || !ATTRIBUTES.contains(name)) continue;
            String safe = safeValue(value);
            if (safe != null) to.setAttribute(name, safe);
        }
        for (Node child = from.getFirstChild(); child != null; child = child.getNextSibling()) {
            if (child.getNodeType() == Node.ELEMENT_NODE) {
                Element element = (Element) child;
                if (SVG_NS.equals(element.getNamespaceURI()) && ELEMENTS.contains(localName(element))) {
                    to.appendChild(copy(element, into, depth + 1, count));
                }
            } else if (child.getNodeType() == Node.TEXT_NODE || child.getNodeType() == Node.CDATA_SECTION_NODE) {
                String parent = localName(from);
                if (Set.of("text", "tspan", "title", "desc").contains(parent)) {
                    to.appendChild(into.createTextNode(child.getNodeValue()));
                }
            }
            // Comments, processing instructions and entity references are dropped.
        }
        return to;
    }

    /** Drops values that could reach outside the document or carry script. */
    static String safeValue(String value) {
        String lower = value.toLowerCase(Locale.ROOT);
        if (lower.contains("javascript:") || lower.contains("data:") || lower.contains("expression(")
                || lower.contains("<") || lower.contains("\\")) {
            return null;
        }
        Matcher url = URL_FUNCTION.matcher(value);
        while (url.find()) {
            String target = url.group(1).trim().replaceAll("^['\"]|['\"]$", "");
            if (!LOCAL_REF.matcher(target).matches()) return null;
        }
        return value;
    }

    private static Document parse(byte[] input) {
        try {
            DocumentBuilder builder = hardenedFactory().newDocumentBuilder();
            builder.setEntityResolver((publicId, systemId) -> {
                throw new IllegalArgumentException("Entidades externas não são permitidas.");
            });
            builder.setErrorHandler(new org.xml.sax.helpers.DefaultHandler() {
                @Override
                public void fatalError(org.xml.sax.SAXParseException error) throws org.xml.sax.SAXException {
                    throw error;
                }
            });
            return builder.parse(new ByteArrayInputStream(input));
        } catch (IllegalArgumentException rejected) {
            throw rejected;
        } catch (Exception malformed) {
            throw new IllegalArgumentException("O SVG é inválido ou usa recursos não permitidos (DTD/entidades).");
        }
    }

    static DocumentBuilderFactory hardenedFactory() throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        factory.setXIncludeAware(false);
        factory.setExpandEntityReferences(false);
        return factory;
    }

    private static byte[] serialize(Document document) throws Exception {
        TransformerFactory factory = TransformerFactory.newInstance();
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET, "");
        Transformer transformer = factory.newTransformer();
        transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
        transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "no");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        transformer.transform(new DOMSource(document), new StreamResult(out));
        return out.toByteArray();
    }

    private static Integer dimension(Element root, String attribute, int viewBoxIndex) {
        Matcher number = NUMBER.matcher(root.getAttribute(attribute));
        if (number.matches()) return positive(number.group(1));
        List<String> viewBox = new ArrayList<>(List.of(root.getAttribute("viewBox").trim().split("[\\s,]+")));
        return viewBox.size() == 4 ? positive(viewBox.get(2 + viewBoxIndex)) : null;
    }

    private static Integer positive(String value) {
        try {
            long rounded = Math.round(Double.parseDouble(value));
            return rounded > 0 && rounded <= 100_000 ? (int) rounded : null;
        } catch (NumberFormatException invalid) {
            return null;
        }
    }

    private static String localName(Node node) {
        return node.getLocalName() == null ? node.getNodeName() : node.getLocalName();
    }
}
