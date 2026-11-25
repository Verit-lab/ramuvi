import assert from "node:assert/strict";
import test from "node:test";
import { safeContentHref, safeExternalUrl } from "../lib/content-links";

test("source links accept only absolute http(s) URLs", () => {
  assert.equal(safeExternalUrl("https://ramuvi.io/a?b=1"), "https://ramuvi.io/a?b=1");
  assert.equal(safeExternalUrl("http://example.org"), "http://example.org/");
  for (const rejected of [
    null, undefined, "", "javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)",
    "data:text/html,<script>", "vbscript:msgbox", "mailto:a@b.c", "/interno", "relativo", "//evil.example", "https//x",
  ]) {
    assert.equal(safeExternalUrl(rejected), null, String(rejected));
  }
});

test("Markdown links additionally allow in-page anchors and same-site paths, never protocol-relative", () => {
  assert.equal(safeContentHref("#selecao-2"), "#selecao-2");
  assert.equal(safeContentHref("/learn/journeys"), "/learn/journeys");
  assert.equal(safeContentHref("https://ramuvi.io"), "https://ramuvi.io/");
  for (const rejected of ["//evil.example/x", "#com espaço", "#<script>", "javascript:void(0)", "data:,x", "./rel", "../up"]) {
    assert.equal(safeContentHref(rejected), null, rejected);
  }
});
