import { componentBlock, readTeacherAppSource } from "./support/teacher-source";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

function overviewSource(): string {
  return componentBlock(readTeacherAppSource(), "OverviewView");
}

test("teacher topbar treats Biblioteca as a global destination instead of a CTA", () => {
  const app = readTeacherAppSource();

  assert.match(app, /topbar-global-nav/);
  assert.match(app, /aria-label="Turmas"/);
  assert.match(app, /aria-label="Biblioteca"/);
  assert.doesNotMatch(app, /className="button ghost"[^>]*>Biblioteca/);
});

test("classroom overview stays focused on discovery and entry", () => {
  const overview = overviewSource();

  assert.match(overview, /Buscar turma por nome ou código/);
  assert.match(overview, /Acesso recente/);
  assert.match(overview, /overview-class-card-open/);
  assert.match(overview, /classroom\.active \? "Turma ativa" : "Turma inativa"/);
  assert.doesNotMatch(overview, /onOpenIntegrations/);
  assert.doesNotMatch(overview, /eventos XP/);
  assert.doesNotMatch(overview, /Arquivada do fluxo ativo/);
});

test("overview I3.1: clear metric labels, single-pass counts and accessible card menu", () => {
  const overview = read("components/teacher/OverviewView.tsx");
  const css = read("styles/classroom-overview.css");

  assert.match(overview, /label="Sessões da Arena"/);
  assert.doesNotMatch(overview, /Sessões agora/);
  assert.match(overview, /vínculos, não alunos únicos/);
  assert.match(overview, /buildClassroomCardCounts\(data\.enrollments, data\.activities\)/);
  assert.doesNotMatch(overview, /data\.enrollments\.filter\(\(item\) => item\.classroomId === classroom\.id/);
  assert.match(overview, /event\.key !== "Escape"/);
  assert.match(overview, /triggerFor\(\)\?\.focus\(\)/);
  assert.match(overview, /"pointerdown"/);
  assert.match(css, /\.overview-page \.overview-class-card-foot \.live-pill\.compact \{[^}]*color:\s*var\(--ds-live-text\)/);
  assert.match(css, /\.overview-page \.overview-class-card-foot \.live-pill\.compact > span \{[^}]*background:\s*var\(--ds-live\)/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test("buildClassroomCardCounts keeps filter semantics in one pass", async () => {
  const { buildClassroomCardCounts } = await import("../lib/classroom-overview");
  const counts = buildClassroomCardCounts(
    [
      { classroomId: "a", active: true },
      { classroomId: "a", active: false },
      { classroomId: "b", active: true },
    ],
    [{ classroomId: "a" }, { classroomId: "a" }, { classroomId: null }],
  );
  assert.deepEqual(counts.get("a"), { enrollments: 1, activities: 2 });
  assert.deepEqual(counts.get("b"), { enrollments: 1, activities: 0 });
  assert.equal(counts.get("c"), undefined);
});

test("overview cards fill the content width with a stable selected-card cue", () => {
  const css = read("styles/classroom-overview.css");
  const layout = read("app/layout.tsx");
  const tokens = read("styles/tokens.css");
  const globals = read("app/globals.css");

  assert.match(css, /grid-template-columns:\s*repeat\(3, minmax\(0, 42rem\)\)/);
  assert.match(css, /\.overview-class-card\.selected::before/);
  assert.match(css, /width:\s*0\.25rem/);
  assert.match(css, /\.overview-class-card\.selected::before[\s\S]*transform:\s*none/);
  assert.match(css, /\.overview-class-card-open[\s\S]*flex-direction:\s*column/);
  assert.match(css, /\.overview-class-meta[\s\S]*margin-top:\s*auto/);
  assert.match(css, /background:\s*var\(--ds-surface\)/);
  assert.match(css, /border:\s*1px solid var\(--ds-border\)/);
  assert.match(tokens, /--ds-shadow-panel:\s*var\(--theme-shadow-panel\)/);
  assert.doesNotMatch(layout, /classroom-overview\.css/);
  assert.match(read("styles/app-ui.css"), /@import "\.\/classroom-overview\.css"/);
  assert.match(read("app/teach/layout.tsx"), /@\/styles\/app-ui\.css/);
  assert.match(tokens, /--ds-shadow-elevated:\s*var\(--theme-shadow-elevated\)/);
  assert.doesNotMatch(globals, /\.overview-class-card:before\{content:"<\/>"/);
});

test("Signature preserves configured identity, independent actions and compact profile", () => {
  const source = read("components/teacher/OverviewView.tsx");
  const app = read("components/ArenaApp.tsx");
  assert.match(source, /style=\{theme.style\}/);
  assert.match(source, /overview-class-card-arcs/);
  assert.match(source, /overview-class-card-cta/);
  assert.match(source, /Nenhuma sessão em andamento/);
  assert.match(source, /\{theme.glyph\}/);
  assert.match(source, /classroom.code \? <span/);
  assert.doesNotMatch(source, /"Sem código"/);
  assert.match(app, /topbar-profile topbar-profile-compact/);
  assert.match(app, /topbar-profile-menu-header/);
});
