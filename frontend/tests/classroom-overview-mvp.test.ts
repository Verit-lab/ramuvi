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
  assert.match(overview, /Recentes/);
  assert.match(overview, /ClassroomSignature/);
  const signature = read("components/teacher/ClassroomSignature.tsx");
  assert.match(signature, /!classroom\.active && <span className="overview-class-inactive">Turma inativa/);
  assert.doesNotMatch(signature, /Turma ativa|overview-class-kicker/);
  assert.match(signature, /aria-describedby=\{statusId\}/);
  assert.doesNotMatch(overview, /onOpenIntegrations/);
  assert.doesNotMatch(overview, /eventos XP/);
  assert.doesNotMatch(overview, /Arquivada do fluxo ativo/);
});

test("overview I3.1: clear metric labels, single-pass counts and centralized management", () => {
  const overview = read("components/teacher/OverviewView.tsx");
  const css = read("styles/classroom-overview.css");

  assert.match(overview, /label="Sessões ativas"/);
  assert.doesNotMatch(overview, /Sessões agora/);
  assert.match(overview, /vínculos, não alunos únicos/);
  assert.match(overview, /buildClassroomCardCounts\(data\.enrollments, data\.activities\)/);
  assert.doesNotMatch(overview, /data\.enrollments\.filter\(\(item\) => item\.classroomId === classroom\.id/);
  assert.doesNotMatch(overview, /openCardMenuId|toggleClassroomActive|data-card-menu-trigger/);
  assert.match(read("components/teacher/ClassroomSignature.tsx"), /overview-class-session-live/);
  assert.match(css, /--signature-live:/);
  assert.match(read("components/teacher/ClassroomManagementPage.tsx"), /Reativar turma/);
  assert.match(read("components/teacher/ClassroomManagementPage.tsx"), /Arquivar turma/);
  assert.match(read("components/teacher/ClassroomManagementPage.tsx"), /Excluir esta turma/);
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

  assert.match(read("styles/teach-mobile.css"), /grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,30rem\),1fr\)\)/);
  assert.doesNotMatch(css, /\.overview-class-card\.selected::before/);
  assert.match(css, /\.overview-class-card\.selected \{[^}]*border-color:/);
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

test("Signature preserves configured identity, single access action and compact profile", () => {
  const source = read("components/teacher/ClassroomSignature.tsx");
  const app = read("components/ArenaApp.tsx");
  assert.match(source, /style=\{theme.style\}/);
  assert.match(source, /overview-class-card-arcs/);
  assert.match(source, /overview-class-card-cta/);
  assert.match(source, /Sem sessão ativa/);
  assert.match(source, /<ClassroomSymbol icon=\{theme.icon\}/);
  assert.match(read("components/teacher/ClassroomCreateModal.tsx"), /<ClassroomSignature/);
  assert.match(source, /classroom.code \? <span/);
  assert.doesNotMatch(source, /"Sem código"/);
  assert.match(app, /topbar-profile topbar-profile-compact/);
  assert.match(app, /topbar-profile-menu-header/);
});

test("catalog metrics distinguish active classroom enrollment links from all activities and live sessions", async () => {
  const { summarizeOverview } = await import("../lib/classroom-overview");
  const input = {
    classrooms:[{id:"a",active:true},{id:"b",active:false}],
    enrollments:[{classroomId:"a",active:true},{classroomId:"a",active:false},{classroomId:"b",active:true}],
    activities:[{classroomId:"a"},{classroomId:"b"}],
    sessions:[{id:"live",status:"ACTIVE"},{id:"finished",status:"FINISHED"},{id:"ended",status:"ACTIVE",endedAt:"2026-12-05"}],
  } as Parameters<typeof summarizeOverview>[0];
  const result=summarizeOverview(input);
  assert.equal(result.activeCount,1);
  assert.equal(result.inactiveCount,1);
  assert.equal(result.activeEnrollmentCount,1);
  assert.equal(result.activityCount,2);
  assert.deepEqual(result.activeSessions.map(item=>item.id),["live"]);
});
