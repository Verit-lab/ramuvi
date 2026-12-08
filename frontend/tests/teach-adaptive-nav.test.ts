import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

// I2.1 — contrato estático da navegação adaptativa Teach (complementa o E2E).
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("one nav tree: three tabs plus Arena; legacy routes map to contextual parents", () => {
  const source = read("components/teacher/ClassroomHome.tsx");
  for (const id of ["home", "activities", "journeys"]) {
    assert.match(source, new RegExp(`\\{ id: "${id}"`), id);
  }
  assert.match(source, /ranking: "home"/);
  assert.doesNotMatch(source, /\{ id: "students"/);
  assert.equal((source.match(/className="classroom-section-nav"/g) ?? []).length, 1, "single nav tree");
  assert.doesNotMatch(source, /\{ id: "(ranking|history)"/);
  assert.match(source, /aria-selected=\{tab === item.id \|\| contextParent === item.id\}/);
});

test("Arena destination only opens the existing arena view", () => {
  const app = read("components/ArenaApp.tsx");
  const tabs = app.slice(app.indexOf("<ClassroomWorkspaceTabs"), app.indexOf("/>", app.indexOf("<ClassroomWorkspaceTabs")));
  assert.match(tabs, /onOpenArena=\{\(\) => setView\("arena"\)\}/);
  assert.doesNotMatch(tabs, /startSession|createSession/);
  assert.match(read("components/teacher/ClassroomHome.tsx"), /onTabChange\("ranking"\)/);
  assert.match(app, /historyContent=\{<HistoryView/);
});

test("compact top navigation is in flow below 1024px, without horizontal scroll", () => {
  const css = read("styles/mobile-reflow.css");
  const start = css.indexOf("@media (max-width: 1023.98px)");
  assert.ok(start > 0, "I2.1 breakpoint");
  const block = css.slice(start, css.indexOf("\n}\n", start));
  assert.match(block, /\.classroom-workspace \.classroom-section-nav\s*\{\s*position: relative/);
  assert.match(block, /env\(safe-area-inset-left/);
  assert.match(block, /env\(safe-area-inset-right/);
  assert.doesNotMatch(block, /position: fixed|classroom-bottom-nav-space/);
  assert.match(block, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(block, /min-height: 2\.75rem/);
  assert.doesNotMatch(block, /overflow-x: auto|touch-action: pan-x/);
  assert.doesNotMatch(block, /z-index: \d+/);
  // Desktop retains Arena and uses the same contextual links.
  assert.match(css.slice(0, start), /@media \(min-width: 1024px\)/);
  assert.match(css.slice(0, start), /\.classroom-workspace \.classroom-section-arena\s*\{[\s\S]*?display: inline-flex/);
  assert.match(css.slice(0, start), /\.classroom-context \{ display: block; \}/);
});

test("C4.3 Teach and Learn use a single accessible signature, not split labels", () => {
  const lockup = read("components/brand/RamuviLockup.tsx");
  assert.equal((lockup.slice(lockup.indexOf("export default function RamuviLockup")).match(/<svg /g) ?? []).length, 1);
  assert.match(lockup, /aria-label=\{environment \? BRAND\[environment\] : BRAND.name\}/);
  const app = read("components/ArenaApp.tsx");
  assert.match(app, /<RamuviLockup environment="teach"/);
  assert.doesNotMatch(app, /<strong>RAMUVI<\/strong>[\s\S]*?<small>Teach<\/small>/);
  assert.match(read("components/TeacherLogin.tsx"), /<RamuviLockup environment="teach"/);
  assert.match(read("components/arena/live/ArenaLiveChrome.tsx"), /<RamuviLockup environment="teach"/);
  assert.match(read("components/student/StudentAccountAccess.tsx"), /<RamuviLockup environment="learn"/);
});

test("compact Teach header preserves the profile gutter through tablet widths", () => {
  const css = read("styles/mobile-reflow.css");
  assert.match(css, /@media \(max-width: 1023\.98px\)\s*\{[\s\S]*?\.contextual-topbar\s*\{\s*padding-inline: min\(var\(--content-gutter\), 1rem\)/);
  assert.match(css, /\.contextual-topbar \.app-topbar-actions\s*\{\s*grid-column: -2 \/ -1;\s*grid-row: 1;/);
});

test("Learn navigation never starts speculative RSC prefetch during identity transitions", () => {
  // Keep the existing no-prefetch policy for persistent navigation, transient
  // account screens and empty/error states alike. Explicit navigation remains.
  let count = 0;
  function audit(directory: string) {
    for (const entry of readdirSync(resolve(process.cwd(), directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) audit(path);
      else if (entry.name.endsWith(".tsx")) {
        const source = read(path);
        for (const [link] of source.matchAll(/<Link\b[^>]*>/g)) {
          count++;
          assert.match(link, /prefetch=\{false\}/, `${path}: ${link}`);
        }
      }
    }
  }
  for (const root of ["app/learn", "components/study", "components/student"]) audit(root);
  assert.ok(count >= 10, "cover persistent and transient Learn links");
});

test("desktop management is a separate contextual action; compact retains Home footer", () => {
  const source = read("components/teacher/ClassroomHome.tsx");
  const app = read("components/ArenaApp.tsx");
  const css = read("styles/teach-mobile.css");
  assert.match(source, /<\/div>\s*\{onOpenArena &&[\s\S]*?className="classroom-section-manage"/);
  assert.match(source, /data-testid="classroom-nav-manage"/);
  assert.match(source, /data-testid="classroom-management-footer"/);
  assert.match(app, /onManageClassroom=\{\(\) => openClassroomSettings\(activeClassroom.id\)\}/);
  assert.match(css, /\.classroom-section-manage \{ display:none; \}/);
  assert.match(css, /@media \(min-width:1200px\)[\s\S]*?\.classroom-workspace \.classroom-section-manage[\s\S]*?margin-inline-start:auto/);
  assert.doesNotMatch(source, /managementDesktop/);
});
