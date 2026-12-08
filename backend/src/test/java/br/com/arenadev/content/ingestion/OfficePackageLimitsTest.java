package br.com.arenadev.content.ingestion;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OfficePackageLimitsTest {
    private static MockMultipartFile packageFile(String extension, int extraEntries, long partBytes,
                                                  String mainPart, int largeParts) throws Exception {
        try (var bytes = new ByteArrayOutputStream()) {
            try (var zip = new ZipOutputStream(bytes)) {
                for (String name : new String[]{"[Content_Types].xml", mainPart}) {
                    zip.putNextEntry(new ZipEntry(name));
                    zip.write("<synthetic/>".getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    zip.closeEntry();
                }
                for (int n = 0; n < extraEntries; n++) {
                    zip.putNextEntry(new ZipEntry("parts/" + n));
                    zip.closeEntry();
                }
                byte[] chunk = new byte[8192];
                for (int n = 0; n < largeParts; n++) {
                    zip.putNextEntry(new ZipEntry("large/" + n));
                    for (long remaining = partBytes; remaining > 0;) {
                        int size = (int) Math.min(remaining, chunk.length);
                        zip.write(chunk, 0, size);
                        remaining -= size;
                    }
                    zip.closeEntry();
                }
            }
            return new MockMultipartFile("file", "fixture" + extension,
                    "application/octet-stream", bytes.toByteArray());
        }
    }

    @Test
    void acceptsStandardPackageAndRejectsWrongDocumentFamilyBeforeParsing() throws Exception {
        var docx = packageFile(".docx", 2, 0, "word/document.xml", 0);
        assertThatCode(() -> OfficePackageLimits.requireValid(docx, ".docx")).doesNotThrowAnyException();
        assertThatThrownBy(() -> OfficePackageLimits.requireValid(docx, ".pptx"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("extensão Office");
        var disguised = packageFile(".docx", 0, 0, "other/document.xml", 0);
        assertThatThrownBy(() -> new ContentFileExtractionService().extract(disguised))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("extensão Office");
    }

    @Test
    void refusesTooManyParts() throws Exception {
        var file = packageFile(".docx", OfficePackageLimits.MAX_ENTRIES, 0, "word/document.xml", 0);
        assertThatThrownBy(() -> OfficePackageLimits.requireValid(file, ".docx"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("quantidade excessiva");
    }

    @Test
    void refusesOversizedActualPartWithUnknownDeclaredSize() throws Exception {
        var file = packageFile(".docx", 0, OfficePackageLimits.MAX_PART_BYTES + 1, "word/document.xml", 1);
        assertThatThrownBy(() -> OfficePackageLimits.requireValid(file, ".docx"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("limite descompactado");
    }

    @Test
    void refusesCombinedExpansionEvenIfIndividualPartsAreBelowLimit() throws Exception {
        var file = packageFile(".pptx", 0, 26L * 1024 * 1024, "ppt/presentation.xml", 4);
        assertThatThrownBy(() -> OfficePackageLimits.requireValid(file, ".pptx"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("limite descompactado");
    }
}
