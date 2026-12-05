import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { attributeValue, elementDecision } from "../lib/html-static-policy";
import { renderedHeadingTitles } from "../lib/content-anchors";

test("structural elements are kept, active ones dropped with their content, unknown ones unwrapped", () => {
  for (const tag of ["table", "th", "td", "figure", "figcaption", "details", "summary", "sup", "sub", "blockquote", "img"]) {
    assert.equal(elementDecision(tag), "keep", tag);
  }
  for (const tag of ["script", "style", "iframe", "object", "embed", "form", "input", "svg", "math", "template", "link", "meta"]) {
    assert.equal(elementDecision(tag), "drop", tag);
  }
  for (const tag of ["a", "h1", "h2", "font", "center", "section", "marquee"]) {
    assert.equal(elementDecision(tag), "unwrap", tag);
  }
});

test("attributes are allowlisted per element and their values validated", () => {
  assert.equal(attributeValue("td", "colspan", " 3 "), "3");
  assert.equal(attributeValue("td", "colspan", "9999"), null);
  assert.equal(attributeValue("th", "scope", "COL"), "col");
  assert.equal(attributeValue("th", "scope", "javascript:x"), null);
  assert.equal(attributeValue("img", "src", "ramuvi-asset:8f0c1f6e-0b6a-4a55-9d4c-2c9f5c3d1e77"), "ramuvi-asset:8f0c1f6e-0b6a-4a55-9d4c-2c9f5c3d1e77");
  for (const [tag, name, value] of [["img", "src", "https://evil.example/a.png"], ["img", "src", "javascript:alert(1)"],
    ["p", "onclick", "alert(1)"], ["p", "style", "color:red"], ["p", "class", "x"], ["div", "id", "y"],
    ["td", "background", "x"], ["span", "title", "x"]] as const) {
    assert.equal(attributeValue(tag, name, value), null, `${tag} ${name}`);
  }
});

test("static HTML blocks never create sections", () => {
  assert.deepEqual(renderedHeadingTitles("# A\n\n```html-static\n<h2>não é seção</h2>\n```\n\n## B"), ["A", "B"]);
});

test("the reader never injects HTML strings", () => {
  const source = readFileSync(resolve(process.cwd(), "components/StaticHtml.tsx"), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML\s*=|insertAdjacentHTML|outerHTML/);
  assert.match(source, /new DOMParser\(\)\.parseFromString\(html, "text\/html"\)/);
});

test("inherited object properties never grant an HTML element or attribute", () => {
  for (const tag of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.equal(elementDecision(tag), "unwrap");
    assert.equal(attributeValue(tag, "src", "ramuvi-asset:00000000-0000-4000-8000-000000000001"), null);
  }
});
