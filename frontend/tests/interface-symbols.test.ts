import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { INTERFACE_SYMBOLS } from "../lib/interface-symbols";

test("Ramuvi Interface exports match canonical SVG paths", () => {
  assert.equal(Object.keys(INTERFACE_SYMBOLS).length, 40);
  for (const [id, path] of Object.entries(INTERFACE_SYMBOLS)) {
    const svg = readFileSync(`../design/ramuvi-interface/${id}.svg`, "utf8");
    assert.ok(svg.includes(`d="${path}"`));
    assert.ok(svg.includes('viewBox="0 0 24 24"'));
    assert.ok(svg.includes('stroke-width="1.75"'));
    assert.ok(svg.includes('stroke="currentColor"'));
  }
});

test("E Marco keeps navigation and disclosure distinct", () => {
  assert.notEqual(INTERFACE_SYMBOLS.forward, INTERFACE_SYMBOLS.chevron);
  assert.notEqual(INTERFACE_SYMBOLS.back, INTERFACE_SYMBOLS.collapse);
  assert.equal(INTERFACE_SYMBOLS.expand, INTERFACE_SYMBOLS["chevron-down"]);
  assert.equal(INTERFACE_SYMBOLS.close.split("M").length - 1, 4);
  assert.match(INTERFACE_SYMBOLS.chevron, /M18.5 8V16$/);
  assert.match(INTERFACE_SYMBOLS.expand, /M16 18.5H8$/);
  assert.match(INTERFACE_SYMBOLS.collapse, /M8 5.5H16$/);
});
