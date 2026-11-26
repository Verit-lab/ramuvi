package br.com.arenadev.content;

import br.com.arenadev.content.ingestion.ContentFileExtractionService;
import br.com.arenadev.content.ingestion.ContentIngestionSource;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ContentFileExtractionServiceTest {
    private final ContentFileExtractionService service = new ContentFileExtractionService();

    @Test
    void extractsPlainTextWithoutPersistingTheUploadedFile() {
        var file = new MockMultipartFile(
                "file",
                "roteiro.txt",
                "text/plain",
                "Introdução\n\nPrática orientada".getBytes(StandardCharsets.UTF_8)
        );

        var extracted = service.extract(file);

        assertThat(extracted.filename()).isEqualTo("roteiro.txt");
        assertThat(extracted.source()).isEqualTo(ContentIngestionSource.TEXT);
        assertThat(extracted.content()).contains("Introdução", "Prática orientada");
    }

    @Test
    void markdownFilePreservesWhitespaceInCodeAndLists() {
        String text = "# Material\n\n" + "```python\nif True:\n    print(42)\n```\n\n- item\n    - nested\n";
        var file = new MockMultipartFile("file", "material.md", "text/markdown", text.getBytes(StandardCharsets.UTF_8));
        var extracted = service.extract(file);
        assertThat(extracted.source()).isEqualTo(ContentIngestionSource.MARKDOWN);
        assertThat(extracted.content()).contains("    print(42)", "    - nested");
    }

    @Test
    void extractsRealDocxContentWithApacheTika() throws Exception {
        byte[] bytes;
        try (XWPFDocument document = new XWPFDocument(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            document.createParagraph().createRun().setText("MÓDULO 1 — FUNDAMENTOS");
            document.createParagraph().createRun().setText("Modelagem conceitual e relacionamentos.");
            document.write(output);
            bytes = output.toByteArray();
        }

        var file = new MockMultipartFile(
                "file",
                "apostila.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                bytes
        );

        var extracted = service.extract(file);

        assertThat(extracted.filename()).isEqualTo("apostila.docx");
        assertThat(extracted.source()).isEqualTo(ContentIngestionSource.FILE);
        assertThat(extracted.content()).contains("MÓDULO 1", "Modelagem conceitual");
    }

    @Test
    void extractsRealPptxContentWithApacheTika() throws Exception {
        byte[] bytes;
        try (XMLSlideShow presentation = new XMLSlideShow(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            var slide = presentation.createSlide();
            slide.createTextBox().setText("MÓDULO 2 — NORMALIZAÇÃO");
            slide.createTextBox().setText("Primeira, segunda e terceira forma normal.");
            presentation.write(output);
            bytes = output.toByteArray();
        }

        var file = new MockMultipartFile(
                "file",
                "aula.pptx",
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                bytes
        );

        var extracted = service.extract(file);

        assertThat(extracted.filename()).isEqualTo("aula.pptx");
        assertThat(extracted.source()).isEqualTo(ContentIngestionSource.FILE);
        assertThat(extracted.content()).contains("NORMALIZAÇÃO", "terceira forma normal");
    }

    @Test
    void extractsRealPdfContentWithApacheTika() throws Exception {
        byte[] bytes;
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(72, 720);
                content.showText("Database normalization and relational modeling");
                content.endText();
            }
            document.save(output);
            bytes = output.toByteArray();
        }

        var file = new MockMultipartFile("file", "material.pdf", "application/pdf", bytes);
        var extracted = service.extract(file);

        assertThat(extracted.filename()).isEqualTo("material.pdf");
        assertThat(extracted.source()).isEqualTo(ContentIngestionSource.FILE);
        assertThat(extracted.content()).contains("Database normalization", "relational modeling");
    }

    @Test
    void rejectsUnknownFileFormatsBeforeParsing() {
        var file = new MockMultipartFile("file", "arquivo.exe", "application/octet-stream", new byte[]{1, 2, 3});

        assertThatThrownBy(() -> service.extract(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Formato não suportado");
    }

    @Test
    void refusesAFileLongerThanTheAnalysisLimitInsteadOfCuttingItsEnd() {
        String text = "Banco de dados organiza informação. ".repeat(30_000);
        var file = new MockMultipartFile("file", "livro.txt", "text/plain", text.getBytes(StandardCharsets.UTF_8));

        assertThatThrownBy(() -> service.extract(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("mais de 1 milhão de caracteres");
    }

    @Test
    void keepsTheEndOfAFileAboveTheFormerLimit() {
        String text = "Banco de dados organiza informação. ".repeat(5_000) + "FIM DO MATERIAL";
        var file = new MockMultipartFile("file", "apostila.txt", "text/plain", text.getBytes(StandardCharsets.UTF_8));

        var extracted = service.extract(file);

        assertThat(extracted.content().length()).isGreaterThan(120_000);
        assertThat(extracted.content()).endsWith("FIM DO MATERIAL");
    }

    @Test
    void contentMustMatchTheDeclaredExtension() {
        var service = new br.com.arenadev.content.ingestion.ContentFileExtractionService();
        byte[] html = "<html><script>alert(1)</script></html>".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        byte[] binary = {0x00, 0x01, 0x02, (byte) 0xFF, 0x00};
        Object[][] disguised = {
                {"aula.pdf", html}, {"aula.docx", html}, {"aula.ppt", html},
                {"notas.md", binary}, {"notas.txt", new byte[] {'a', 0x00, 'b'}},
        };
        for (Object[] item : disguised) {
            var file = new MockMultipartFile("file", (String) item[0], "application/octet-stream", (byte[]) item[1]);
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.extract(file)).as((String) item[0])
                    .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("não corresponde à extensão");
        }
    }

    @Test
    void legacyTextEncodingsCommonAmongTeachersStillImport() {
        var service = new br.com.arenadev.content.ingestion.ContentFileExtractionService();
        var cp1252 = new MockMultipartFile("file", "aula.txt", "text/plain",
                ("# Introdução à programação\n\nEsta aula apresenta variáveis, condições e repetições. "
                        + "Também discutimos funções, parâmetros e a organização do código em módulos, "
                        + "com exercícios de revisão ao final de cada seção.").getBytes(java.nio.charset.Charset.forName("windows-1252")));
        org.assertj.core.api.Assertions.assertThat(service.extract(cp1252).content()).as("Windows-1252").contains("programa");
    }

    @Test
    void utf16TextWithBomStillImports() {
        var service = new br.com.arenadev.content.ingestion.ContentFileExtractionService();
        var utf16 = new MockMultipartFile("file", "aula.md", "text/markdown",
                ("\uFEFF# Aula de banco de dados\n\nConteúdo salvo em UTF-16 por um editor de texto comum, "
                        + "com acentuação e várias frases para análise.").getBytes(java.nio.charset.StandardCharsets.UTF_16LE));
        org.assertj.core.api.Assertions.assertThat(service.extract(utf16).content()).as("UTF-16").contains("banco de dados");
    }
}
