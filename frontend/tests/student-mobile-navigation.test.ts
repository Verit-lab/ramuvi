import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync("components/study/StudyShell.tsx", "utf8");
const css = readFileSync("components/study/study.module.css", "utf8");

test("Learn keeps four primary destinations and a separate account entry", () => {
  const nav = shell.match(/<nav className=\{styles\.mobilePrimary\}[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.deepEqual(Array.from(nav.matchAll(/href="([^"]+)"/g), match => match[1]),
    ["/learn", "/learn/journeys", "/learn/live", "/learn/achievements"]);
  assert.equal((nav.match(/aria-current=/g) ?? []).length, 4);
  assert.match(shell, /className=\{styles\.mobileAccount\}/);
  assert.match(shell, /aria-label="Minha conta"/);
  assert.doesNotMatch(shell, /mobileMenuOpen|mobileMenuButton|student-mobile-navigation|href="\/learn\/profile"/);
  assert.match(css, /\.mobilePrimary\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});
test("contextual Library uses shell capabilities and does not add a mobile primary destination", () => {
  for (const file of ["app/learn/page.tsx", "app/learn/journeys/page.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /useShellStudentCapabilities\(\)/);
    assert.match(source, /capabilities\?\.personalLibrary && <Link[^>]+href="\/learn\/library"/);
  }
  assert.match(shell, /personalLibrary && <Link[^>]+href="\/learn\/library"/);
});
