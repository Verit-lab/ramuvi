import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { decodeDeclarativeDocument, initialInteractiveState, interact } from "../lib/declarative-interactive";

const cases = JSON.parse(readFileSync("tests/fixtures/declarative-interactive-v1.json", "utf8")) as
  { name: string; valid: boolean; document: unknown }[];
const doc = decodeDeclarativeDocument(JSON.stringify(cases[0].document));

test("shared declarative conformance vectors", () => {
  assert.ok(cases.length >= 30);
  for (const item of cases) {
    const input = JSON.stringify(item.document);
    if (item.valid) assert.doesNotThrow(() => decodeDeclarativeDocument(input), item.name);
    else assert.throws(() => decodeDeclarativeDocument(input), item.name);
  }
});

test("trusted transitions isolate sessions and only modify the declared state", () => {
  const initial = initialInteractiveState(doc);
  const another = initialInteractiveState(doc);
  const stepped = interact(doc, initial, "raise");
  assert.equal(stepped.get("capacity"), 60);
  assert.equal(initial.get("capacity"), 50);
  assert.equal(another.get("capacity"), 50);
  const changed = interact(doc, stepped, "active_check", true);
  assert.equal(changed.get("active"), true);
  const toggled = interact(doc, changed, "toggle_active");
  assert.equal(toggled.get("active"), false);
  assert.equal(interact(doc, toggled, "eco").get("mode"), "eco");
  assert.equal(interact(doc, toggled, "reset_capacity").get("capacity"), 50);
  assert.equal(interact(doc, toggled, "mode_select", "eco").get("mode"), "eco");
});

test("invalid events, forged targets, incorrect types and out-of-range transitions are no-ops", () => {
  const state = initialInteractiveState(doc);
  for (const [id, value] of [["missing", 50], ["intro", 1], ["capacity_value", 99], ["capacity_range", "99"],
    ["capacity_range", 101], ["capacity_range", NaN], ["active_check", 1], ["mode_select", "unknown"], ["raise", 99]] as const)
    assert.equal(interact(doc, state, id, value), state);
  const full = interact(doc, state, "capacity_range", 100);
  assert.equal(interact(doc, full, "raise"), full);
  const forged = new Map(state);
  forged.set("capacity", 101);
  assert.equal(interact(doc, forged, "reset_capacity"), forged);
});

test("validated document is deeply frozen and large documents fail before parsing", () => {
  assert.ok(Object.isFrozen(doc) && Object.isFrozen(doc.states) && Object.isFrozen(doc.components[5]));
  assert.throws(() => decodeDeclarativeDocument("x".repeat(64 * 1024 + 1)));
  assert.throws(() => decodeDeclarativeDocument("{}{}"));
});
