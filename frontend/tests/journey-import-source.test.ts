import { test } from "node:test";
import assert from "node:assert/strict";
import { detectJourneyImportSource as detect } from "../lib/journey-import-source";

test("I09: pasted material detection preserves intent and supports explicit override", () => {
  assert.equal(detect("# Aula\n\n## Módulo\n\n### Etapa"), "MARKDOWN");
  assert.equal(detect("Aula\n====\nTexto"), "MARKDOWN");
  assert.equal(detect("~~~js\nconsole.log(1)\n~~~"), "MARKDOWN");
  assert.equal(detect("Material simples\nConsulte https://example.com"), "TEXT");
  assert.equal(detect(" https://example.com/a "), "URL");
  assert.equal(detect("https://app.notion.com/p/123"), "NOTION");
  assert.equal(detect("https://notion.so.evil.example/abc"), "URL");
  assert.equal(detect("https://usuario:senha@example.com"), "TEXT");
  assert.equal(detect("https://example.com\nOutras anotações"), "TEXT");
  assert.equal(detect("# Texto", "TEXT"), "TEXT");
  assert.equal(detect("Material simples", "MARKDOWN"), "MARKDOWN");
  assert.equal(detect("https://example.com", "TEXT"), "TEXT");
  assert.equal(detect("javascript:alert(1)", "URL"), "TEXT");
});
