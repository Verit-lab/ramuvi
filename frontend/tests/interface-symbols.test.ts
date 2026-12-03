import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { INTERFACE_SYMBOLS } from "../lib/interface-symbols";

test("Ramuvi Interface exports match canonical SVG paths", () => {
  assert.equal(Object.keys(INTERFACE_SYMBOLS).length, 16);
  for (const [id, path] of Object.entries(INTERFACE_SYMBOLS)) {
    const svg = readFileSync(`../design/ramuvi-interface/${id}.svg`, "utf8");
    assert.ok(svg.includes(`d="${path}"`));
    assert.ok(svg.includes('viewBox="0 0 24 24"'));
    assert.ok(svg.includes('stroke-width="1.75"'));
    assert.ok(svg.includes('stroke="currentColor"'));
  }
});
