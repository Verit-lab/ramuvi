import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { nextTabId, tabElementIds } from "../lib/tabs";

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

test("Button supports semantic variants and loading state", () => {
  const source = read("components/ui/Button.tsx");
  assert.match(source, /"primary"\s*\|\s*"secondary"\s*\|\s*"ghost"\s*\|\s*"danger"/);
  assert.match(source, /aria-busy/);
  assert.match(source, /disabled=\{disabled \|\| loading\}/);
});

test("IconButton requires an accessible label", () => {
  const source = read("components/ui/IconButton.tsx");
  assert.match(source, /label:\s*string/);
  assert.match(source, /aria-label=\{label\}/);
});

test("Tabs keyboard navigation wraps, honours Home/End and skips disabled tabs", () => {
  const items = [{ id: "a" }, { id: "b", disabled: true }, { id: "c" }, { id: "d" }];
  assert.equal(nextTabId(items, "a", "ArrowRight"), "c");
  assert.equal(nextTabId(items, "d", "ArrowRight"), "a");
  assert.equal(nextTabId(items, "a", "ArrowLeft"), "d");
  assert.equal(nextTabId(items, "c", "Home"), "a");
  assert.equal(nextTabId(items, "a", "End"), "d");
  assert.equal(nextTabId(items, "a", "Enter"), null);
  assert.equal(nextTabId(items, "b", "ArrowRight"), null);
  assert.equal(nextTabId([{ id: "only" }], "only", "ArrowRight"), "only");
});

test("Tabs tie each tab to one panel with instance-scoped ids", () => {
  const first = tabElementIds(":r1:", "quiz");
  const other = tabElementIds(":r1:", "learning-check");
  const secondInstance = tabElementIds(":r2:", "quiz");
  assert.equal(first.panelId, other.panelId);
  assert.notEqual(first.tabId, other.tabId);
  assert.notEqual(first.tabId, secondInstance.tabId);
  assert.notEqual(first.panelId, secondInstance.panelId);
  // The ARIA wiring itself (tablist/tab/tabpanel, aria-controls, aria-labelledby)
  // is asserted in the rendered DOM by e2e/arena-shell.spec.ts.
});

test("Field connects label hint error and control", () => {
  const source = read("components/ui/Field.tsx");
  assert.match(source, /htmlFor=\{controlId\}/);
  assert.match(source, /aria-describedby/);
  assert.match(source, /aria-invalid/);
  assert.match(source, /role="alert"/);
});

test("Menu and Breadcrumb expose semantic navigation", () => {
  const menu = read("components/ui/Menu.tsx");
  const breadcrumb = read("components/ui/Breadcrumb.tsx");
  assert.match(menu, /role="menu"/);
  assert.match(menu, /role="menuitem"/);
  assert.match(menu, /Escape/);
  assert.match(breadcrumb, /aria-label=\{label\}/);
  assert.match(breadcrumb, /aria-current/);
});


test("RadioCard keeps native radio semantics inside a reusable choice surface", () => {
  const source = read("components/ui/RadioCard.tsx");
  assert.match(source, /type="radio"/);
  assert.match(source, /name=\{name\}/);
  assert.match(source, /checked=\{checked\}/);
  assert.match(source, /disabled=\{disabled\}/);
  assert.match(source, /onChange=\{onChange\}/);
});
