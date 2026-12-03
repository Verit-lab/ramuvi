import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

test("classroom header switcher restores the themed symbol in desktop context", () => {
  const css = read("components/ClassroomContextSwitcher.module.css");

  assert.match(css, /@media \(min-width: 1024\.01px\)[\s\S]*?\.monogram\s*\{\s*display:\s*grid/);
  assert.match(read("components/ClassroomContextSwitcher.tsx"), /<ClassroomSymbol icon=\{theme.icon\}/);
  assert.match(css, /\.triggerCopy\s*\{[\s\S]*display:\s*inline-flex/);
  assert.match(css, /\.triggerCopy small::before/);
  assert.match(css, /\.open \.chevron\s*\{[\s\S]*transform:\s*rotate\(180deg\)/);
});
