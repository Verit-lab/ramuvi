package br.com.arenadev.content.ingestion;

import org.apache.tika.Tika;
import org.apache.tika.exception.TikaException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.Locale;

@Service
public class ContentFileExtractionService {
    private static final long MAX_FILE_BYTES = 20L * 1024L * 1024L;
    private static final List<String> SUPPORTED_EXTENSIONS = List.of(
            ".md", ".markdown", ".txt", ".pdf", ".doc", ".docx", ".ppt", ".pptx"
    );

    private final Tika tika = new Tika();

    public ContentFileExtractionService() {
        // One character past the limit: Tika truncates silently, so a longer
        // extraction is how an oversized file is detected and refused instead
        // of losing its end without the teacher noticing.
        tika.setMaxStringLength(ContentIngestionLimits.MAX_ANALYSIS_CHARACTERS + 1);
    }

    public ExtractedFile extract(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Selecione um arquivo com conteúdo.");
        }
        if (file.getSize() > MAX_FILE_BYTES) {
            throw new IllegalArgumentException("O arquivo excede o limite de 20 MB.");
        }

        String filename = safeFilename(file.getOriginalFilename());
        String extension = extension(filename);
        if (!SUPPORTED_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException("Formato não suportado. Use PDF, DOC, DOCX, PPT, PPTX, Markdown ou TXT.");
        }

        requireSignatureMatches(file, extension);
        if (extension.equals(".docx") || extension.equals(".pptx")) {
            OfficePackageLimits.requireValid(file, extension);
        }

        try {
            // The (already validated) name lets Tika pick the text parser and detect the charset
            // (UTF-8, Windows-1252, Latin-1, UTF-16) instead of treating legacy text as binary.
            org.apache.tika.metadata.Metadata metadata = new org.apache.tika.metadata.Metadata();
            metadata.set(org.apache.tika.metadata.TikaCoreProperties.RESOURCE_NAME_KEY, filename);
            String text;
            try (var input = file.getInputStream()) {
                text = tika.parseToString(input, metadata);
            }
            if (text.length() > ContentIngestionLimits.MAX_ANALYSIS_CHARACTERS) {
                throw new IllegalArgumentException("O arquivo tem mais de 1 milhão de caracteres de texto, o limite por análise. "
                        + "Divida o material em partes e importe cada uma separadamente.");
            }
            boolean markdown = extension.equals(".md") || extension.equals(".markdown");
            String normalized = markdown
                    ? text.replace("\u0000", "").replace("\r\n", "\n").replace('\r', '\n')
                    : normalize(text);
            if (normalized.isBlank()) {
                throw new IllegalArgumentException("Não foi possível identificar texto útil neste arquivo.");
            }
            ContentIngestionSource source = extension.equals(".md") || extension.equals(".markdown")
                    ? ContentIngestionSource.MARKDOWN
                    : extension.equals(".txt")
                        ? ContentIngestionSource.TEXT
                        : ContentIngestionSource.FILE;
            return new ExtractedFile(filename, normalized, source, extension.substring(1).toUpperCase(Locale.ROOT));
        } catch (IOException | TikaException error) {
            throw new IllegalArgumentException("Não foi possível extrair o conteúdo deste arquivo.", error);
        }
    }

    /**
     * v0.13.0 I4 (audit C-08): the extension alone is not trusted. The first bytes must match
     * the declared family; "text" files must not look binary (NUL bytes outside a UTF-16 BOM).
     * The charset itself (UTF-8, Windows-1252, Latin-1, UTF-16) is left to Tika's detection.
     */
    static void requireSignatureMatches(MultipartFile file, String extension) {
        byte[] head;
        try (var in = file.getInputStream()) {
            head = in.readNBytes(8192);
        } catch (IOException error) {
            throw new IllegalArgumentException("Não foi possível ler o arquivo.", error);
        }
        boolean matches = switch (extension) {
            case ".pdf" -> startsWith(head, new byte[] {'%', 'P', 'D', 'F', '-'});
            case ".docx", ".pptx" -> startsWith(head, new byte[] {'P', 'K', 3, 4});
            case ".doc", ".ppt" -> startsWith(head, new byte[] {(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0,
                    (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1});
            default -> looksLikeText(head);
        };
        if (!matches) {
            throw new IllegalArgumentException("O conteúdo do arquivo não corresponde à extensão "
                    + extension.substring(1).toUpperCase(Locale.ROOT) + ".");
        }
    }

    private static boolean startsWith(byte[] bytes, byte[] prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) if (bytes[i] != prefix[i]) return false;
        return true;
    }

    private static boolean looksLikeText(byte[] head) {
        boolean utf16 = head.length >= 2 && ((head[0] == (byte) 0xFF && head[1] == (byte) 0xFE)
                || (head[0] == (byte) 0xFE && head[1] == (byte) 0xFF));
        if (utf16) return true;
        for (byte value : head) if (value == 0) return false;
        return true;
    }


    public List<String> supportedExtensions() {
        return SUPPORTED_EXTENSIONS.stream().map(value -> value.substring(1).toUpperCase(Locale.ROOT)).toList();
    }

    private static String safeFilename(String value) {
        if (value == null || value.isBlank()) return "material";
        String normalized = value.replace('\\', '/');
        int slash = normalized.lastIndexOf('/');
        return slash >= 0 ? normalized.substring(slash + 1) : normalized;
    }

    private static String extension(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        int dot = lower.lastIndexOf('.');
        return dot < 0 ? "" : lower.substring(dot);
    }

    private static String normalize(String value) {
        if (value == null) return "";
        return value
                .replace("\u0000", "")
                .replace("\r\n", "\n")
                .replace('\r', '\n')
                .replaceAll("[\\t\\x0B\\f]+", " ")
                .replaceAll("[ ]{2,}", " ")
                .replaceAll("\\n{4,}", "\n\n\n")
                .trim();
    }

    public record ExtractedFile(
            String filename,
            String content,
            ContentIngestionSource source,
            String formatLabel
    ) {}
}
