package br.com.arenadev.content.interactive;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class InteractiveDocumentInspectorTest {
    @Test
    void acceptsSelfContainedDocumentWithoutRewritingOrExecuting() throws Exception {
        byte[] bytes = """
                <!doctype html><html lang="pt-BR"><head><title>Simulador</title>
                <style>button{padding:1rem}</style></head><body>
                <button id="next">Avançar</button><output id="result">0</output>
                <script>document.querySelector('#next').addEventListener('click', () => {
                    document.querySelector('#result').textContent = '1';
                });</script></body></html>
                """.getBytes(StandardCharsets.UTF_8);
        byte[] original = bytes.clone();
        var report = InteractiveDocumentInspector.inspect(bytes);
        assertThat(report.compatible()).isTrue();
        assertThat(report.inlineScripts()).isEqualTo(1);
        assertThat(report.title()).isEqualTo("Simulador");
        assertThat(report.sizeBytes()).isEqualTo(original.length);
        assertThat(report.sha256()).isEqualTo(HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(original)));
        assertThat(bytes).containsExactly(original);
        assertThat(report.warnings()).anyMatch(w -> w.contains("não comprova segurança"));
    }

    @Test
    void reportsExternalDependenciesAndActiveNavigationMarkup() {
        var report = inspect("""
                <base href="https://example.test/"><meta http-equiv="refresh" content="0;url=https://example.test">
                <link rel="stylesheet" href="https://example.test/style.css">
                <script src="https://example.test/script.js"></script><script type="module">import './x.js';</script>
                <iframe srcdoc="x"></iframe><object data="x"></object><form action="/api/x"><input type="file"></form>
                <img src="https://example.test/image.png"><a href="javascript:alert(1)">x</a>
                """);
        assertThat(report.compatible()).isFalse();
        assertThat(report.incompatibilities()).contains("Elemento incompatível: base",
                "Metadado http-equiv não permitido.", "Scripts externos não são aceitos.",
                "Módulos JavaScript não são aceitos no perfil inicial.",
                "Elemento incompatível: iframe", "Elemento incompatível: form",
                "Seleção de arquivos não é aceita.", "Referência não autocontida: src em img",
                "Referência não autocontida: href em a");
    }

    @Test
    void allowsFragmentNavigationAndInlineRasterReferenceButNotSvgDocument() {
        assertThat(inspect("<a href='#a'>Voltar</a><img src='data:image/png;base64,AAAA'>").compatible()).isTrue();
        assertThat(inspect("<img src='data:image/svg+xml;base64,AAAA'>").compatible()).isFalse();
        assertThat(inspect("<img srcset='https://example.test/x 2x'>").compatible()).isFalse();
    }

    @Test
    void rejectsInvalidEncodingAndOversizedInputBeforeParsing() {
        assertThatThrownBy(() -> InteractiveDocumentInspector.inspect(new byte[0]))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> InteractiveDocumentInspector.inspect(new byte[]{(byte) 0xff}))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("UTF-8");
        assertThatThrownBy(() -> InteractiveDocumentInspector.inspect(new byte[InteractiveDocumentInspector.MAX_BYTES + 1]))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("512 KiB");
    }

    private static InteractiveDocumentInspector.Report inspect(String html) {
        return InteractiveDocumentInspector.inspect(html.getBytes(StandardCharsets.UTF_8));
    }
}
