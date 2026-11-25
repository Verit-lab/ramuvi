import assert from "node:assert/strict";
import test from "node:test";
import { assetIdFromSrc, assetMarkdown } from "../lib/content-media";
import { renderedHeadingTitles } from "../lib/content-anchors";

const ID = "8f0c1f6e-0b6a-4a55-9d4c-2c9f5c3d1e77";

test("only well-formed managed references are images", () => {
  assert.equal(assetIdFromSrc(`ramuvi-asset:${ID}`), ID);
  assert.equal(assetIdFromSrc(`ramuvi-asset:${ID.toUpperCase()}`), ID);
  for (const other of ["https://example.com/a.png", "data:image/png;base64,AA", "ramuvi-asset:../../x",
    `ramuvi-asset:${ID}/x`, "javascript:alert(1)", "", null, undefined]) {
    assert.equal(assetIdFromSrc(other), null, String(other));
  }
});

test("inserted markdown keeps alt/caption inert and decorative images explicit", () => {
  assert.equal(assetMarkdown(ID, "Diagrama", "Figura 1"), `![Diagrama](ramuvi-asset:${ID} "Figura 1")`);
  assert.equal(assetMarkdown(ID, ""), `![](ramuvi-asset:${ID})`);
  assert.equal(assetMarkdown(ID, "a]b[c\nd", 'x"y'), `![a b c d](ramuvi-asset:${ID} "x y")`);
});

test("an inserted image between headings never creates a section", () => {
  const body = `# A\n\n${assetMarkdown(ID, "# não é título", "## nem isto")}\n\n## B`;
  assert.deepEqual(renderedHeadingTitles(body), ["A", "B"]);
});
