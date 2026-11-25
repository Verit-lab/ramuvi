import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import {
  comparableTitle, planHeadingAnchors, remarkHeadingIds, renderedHeadingTitles,
} from "../lib/content-anchors";
import { splitNotionAsides } from "../lib/notion-callout";
import type { ContentOutlineNode } from "../lib/learning-resource-api";

type Fixture = { name: string; markdown: string; headings: { level: number; title: string; anchor: string }[] };

// Single source shared with backend ContentOutlineParityTest (ADR-0080).
const shared = JSON.parse(readFileSync(
  resolve(__dirname, "../../../backend/src/test/resources/content/outline-parity.json"), "utf8",
)) as { parserVersion: string; fixtures: Fixture[] };

const flatOutline = (fixture: Fixture): ContentOutlineNode[] => fixture.headings.map((heading) => ({
  level: heading.level, title: heading.title, anchor: heading.anchor, sectionPath: [heading.title], children: [],
}));

const segmentsOf = (markdown: string) => splitNotionAsides(markdown).map((segment) => segment.content);

test("shared fixtures target the v2 parser", () => {
  assert.equal(shared.parserVersion, "arena-outline-v2");
  assert.ok(shared.fixtures.length >= 20);
});

for (const fixture of shared.fixtures) {
  test(`reader renders the same headings as the backend: ${fixture.name}`, () => {
    const rendered = segmentsOf(fixture.markdown).flatMap(renderedHeadingTitles).filter(Boolean);
    assert.deepEqual(rendered, fixture.headings.map((heading) => heading.title));
  });

  test(`every canonical anchor reaches its heading: ${fixture.name}`, () => {
    const planned = planHeadingAnchors(segmentsOf(fixture.markdown), flatOutline(fixture))
      .flat().filter((id): id is string => id !== null);
    assert.deepEqual(planned, fixture.headings.map((heading) => heading.anchor));
  });
}

test("frozen v1 outlines with raw Markdown titles stay navigable", () => {
  const v1: ContentOutlineNode[] = [
    { level: 2, title: "**SELECT** e `WHERE`", anchor: "select-e-where", sectionPath: [], children: [] },
    { level: 2, title: "Veja [docs](https://example.com)", anchor: "veja-docs-https-example-com", sectionPath: [], children: [] },
  ];
  assert.deepEqual(planHeadingAnchors(["## **SELECT** e `WHERE`\n\n## Veja [docs](https://example.com)"], v1),
    [["select-e-where", "veja-docs-https-example-com"]]);
});

test("a mismatch leaves the heading without id and never shifts to another anchor", () => {
  const outline: ContentOutlineNode[] = [
    { level: 1, title: "Outro título", anchor: "outro-titulo", sectionPath: [], children: [] },
    { level: 2, title: "B", anchor: "b", sectionPath: [], children: [] },
  ];
  assert.deepEqual(planHeadingAnchors(["# A\n## B"], outline), [[null, "b"]]);
  assert.deepEqual(planHeadingAnchors(["# A"], null), [[null]]);
  assert.deepEqual(planHeadingAnchors(["#\n# A"], [outline[0]]), [[null, null]]);
});

test("ids continue across Notion aside segments", () => {
  const fixture = shared.fixtures.find((item) => item.name === "aside do Notion")!;
  const plan = planHeadingAnchors(segmentsOf(fixture.markdown), flatOutline(fixture));
  assert.ok(plan.length > 1);
  assert.deepEqual(plan.flat(), ["antes", "dentro", "linha", "depois"]);
});

test("remark plugin sets hProperties.id in heading order without touching other nodes", () => {
  const processor = unified().use(remarkParse).use(remarkGfm);
  const tree = processor.parse("# A\n\ntexto\n\n- ## B\n\n## C") as never;
  remarkHeadingIds(["a", null, "c"])()(tree);
  const ids: unknown[] = [];
  const walk = (node: { type: string; data?: { hProperties?: { id?: unknown } }; children?: unknown[] }) => {
    if (node.type === "heading") ids.push(node.data?.hProperties?.id ?? null);
    else if (node.type !== "heading" && node.data?.hProperties?.id) assert.fail("id on non-heading");
    for (const child of node.children ?? []) walk(child as never);
  };
  walk(tree);
  assert.deepEqual(ids, ["a", null, "c"]);
});

test("comparable titles strip only presentation syntax", () => {
  assert.equal(comparableTitle("  **Seleção**  com   WHERE "), "Seleção com WHERE");
  assert.equal(comparableTitle("![x](ramuvi-asset:1) Fim"), "Fim");
});
