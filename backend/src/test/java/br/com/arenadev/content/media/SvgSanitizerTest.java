package br.com.arenadev.content.media;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Synthetic hostile SVG fixtures (v0.13.0 I5, MEDIA_SECURITY.md §2). */
class SvgSanitizerTest {
    private final SvgSanitizer sanitizer = new SvgSanitizer();

    private String clean(String svg) {
        return new String(sanitizer.sanitize(svg.getBytes(StandardCharsets.UTF_8)).bytes(), StandardCharsets.UTF_8);
    }

    @Test
    void keepsStaticDrawingTextAndLocalGradients() {
        var result = sanitizer.sanitize("""
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">
                  <title>Arquitetura</title>
                  <defs><linearGradient id="g"><stop offset="0" stop-color="#075F60"/></linearGradient></defs>
                  <rect x="1" y="1" width="50" height="30" fill="url(#g)" stroke="#142B60"/>
                  <text x="5" y="20" font-size="10">Servidor &amp; banco</text>
                </svg>""".getBytes(StandardCharsets.UTF_8));
        String out = new String(result.bytes(), StandardCharsets.UTF_8);
        assertThat(out).contains("<rect", "fill=\"url(#g)\"", "<title>Arquitetura</title>", "Servidor &amp; banco",
                "xmlns=\"http://www.w3.org/2000/svg\"");
        assertThat(result.width()).isEqualTo(120);
        assertThat(result.height()).isEqualTo(80);
        // Only a viewBox in the source: the output carries an intrinsic size for <img>.
        assertThat(out).contains("width=\"120\"", "height=\"80\"");
    }

    @Test
    void activeContentIsRemoved() {
        String out = clean("""
                <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)">
                  <script>alert(2)</script>
                  <script xlink:href="https://evil.example/x.js"/>
                  <foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><iframe src="javascript:alert(3)"/></div></foreignObject>
                  <style>@import url(https://evil.example/a.css); rect{fill:url(https://evil.example/t)}</style>
                  <a xlink:href="javascript:alert(4)"><rect width="10" height="10" onclick="alert(5)"/></a>
                  <rect width="10" height="10" style="background:url(https://evil.example/s)" fill="url(https://evil.example/f)"/>
                  <image href="https://evil.example/p.png" width="5" height="5"/>
                  <use href="#a"/><use xlink:href="https://evil.example/s.svg#x"/>
                  <animate attributeName="href" to="javascript:alert(6)"/>
                  <set attributeName="onmouseover" to="alert(7)"/>
                  <circle r="3" fill="red" data-x="1" xml:base="https://evil.example/"/>
                </svg>""");
        assertThat(out.toLowerCase()).doesNotContain("script", "onload", "onclick", "foreignobject", "iframe", "style",
                "javascript", "evil.example", "<image", "<use", "<animate", "<set", "<a ", "data-x", "xml:base", "@import");
        assertThat(out).contains("<circle", "fill=\"red\"");
    }

    @Test
    void xxeDtdAndBillionLaughsAreRefused() {
        String xxe = """
                <?xml version="1.0"?>
                <!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>
                <svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>""";
        String laughs = """
                <?xml version="1.0"?>
                <!DOCTYPE svg [<!ENTITY a "lol"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>
                <svg xmlns="http://www.w3.org/2000/svg"><text>&b;</text></svg>""";
        for (String hostile : new String[] {xxe, laughs}) {
            assertThatThrownBy(() -> clean(hostile)).isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("DTD");
        }
    }

    @Test
    void malformedNonSvgAndOversizedInputsAreRefused() {
        assertThatThrownBy(() -> clean("<svg xmlns=\"http://www.w3.org/2000/svg\"><rect></svg>"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> clean("<html><body onload=\"alert(1)\"/></html>"))
                .hasMessageContaining("não é um SVG");
        assertThatThrownBy(() -> clean("<svg><rect/></svg>")).as("SVG without the SVG namespace")
                .hasMessageContaining("não é um SVG");
        String deep = "<svg xmlns=\"http://www.w3.org/2000/svg\">" + "<g>".repeat(80) + "</g>".repeat(80) + "</svg>";
        assertThatThrownBy(() -> clean(deep)).hasMessageContaining("profundo");
        String wide = "<svg xmlns=\"http://www.w3.org/2000/svg\">" + "<rect/>".repeat(6000) + "</svg>";
        assertThatThrownBy(() -> clean(wide)).hasMessageContaining("elementos demais");
        byte[] big = new byte[1024 * 1024 + 1];
        assertThatThrownBy(() -> sanitizer.sanitize(big)).hasMessageContaining("1 MB");
    }

    @Test
    void valueFilterAllowsOnlySameDocumentUrls() {
        assertThat(SvgSanitizer.safeValue("url(#grad)")).isEqualTo("url(#grad)");
        assertThat(SvgSanitizer.safeValue("url('#grad')")).isEqualTo("url('#grad')");
        for (String hostile : new String[] {"url(https://x/y)", "url(data:image/png;base64,AA)", "javascript:alert(1)",
                "url(//x/y)", "expression(alert(1))", "url( javascript:alert(1) )", "<x>"}) {
            assertThat(SvgSanitizer.safeValue(hostile)).as(hostile).isNull();
        }
    }

    @Test
    void detectsSvgUploadsWithoutTrustingTheExtension() {
        assertThat(SvgSanitizer.looksLikeSvg("﻿<?xml version=\"1.0\"?><svg/>".getBytes(StandardCharsets.UTF_8))).isTrue();
        assertThat(SvgSanitizer.looksLikeSvg("  <svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8))).isTrue();
        assertThat(SvgSanitizer.looksLikeSvg("%PDF-1.7".getBytes(StandardCharsets.UTF_8))).isFalse();
    }
}
