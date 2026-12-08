import { readTeacherAppSource } from "./support/teacher-source";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const arena = readTeacherAppSource();
const cta = readFileSync(resolve(process.cwd(), "lib/classroom-arena-cta.ts"), "utf8");

test("home does not expose a quick end-session overflow action", () => {
  assert.doesNotMatch(arena, /arena-launch-overflow/);
  assert.doesNotMatch(arena, /quickFinishSession/);
});

test("ending a session requires explicit confirmation inside Arena", () => {
  assert.match(arena, /title="Encerrar sessão da Arena\?"/);
  assert.match(arena, /Histórico, XP e atividades já salvos/);
  assert.match(arena, /endLock\.current/);
  assert.match(arena, /fetchSessionStatus\(target.id, signal\)/);
});

test("session navigation keeps presence as a contextual Arena tool instead of a top-level tab", () => {
  assert.doesNotMatch(arena, /id:\s*"presence",[\s\S]*?label:\s*"Participantes"/);
  assert.doesNotMatch(arena, /title="Participantes da sessão"/);
  assert.match(arena, /activeTool === "attendance"/);
  assert.match(arena, /title="Presença e acesso"/);
  assert.match(arena, /arena-tool-roster/);
});

test("I5.6 Boss Battle leaves the primary catalogue but keeps its entry, workspace and running-state pin", () => {
  const registry = readFileSync(resolve(process.cwd(), "components/arena/live/arena-navigation.ts"), "utf8");
  assert.match(registry, /id: "boss", label: "Boss Battle"/);
  assert.match(registry, /id: "legacy",[\s\S]*?disclosure: \{ label: "Dinâmicas legadas" \}[\s\S]*?id: "boss"/);
  assert.match(arena, /activeDynamic === "buzzer"/);
  assert.doesNotMatch(arena, /arenaTab === "boss"/);
  assert.match(arena, /Dano manual nesta versão/);
  // The teacher view reports running secondary rounds so the disclosure cannot hide them.
  assert.match(arena, /inProgressDynamics=\{\[/);
  assert.match(arena, /bossLifecycle === "EM ANDAMENTO" \? \["boss" as const\]/);
  assert.match(arena, /buzzerState\.status === "OPEN" \? \["buzzer" as const\]/);
});

test("v0.14 Home uses sessão for the meeting, Arena for the module", () => {
  assert.doesNotMatch(arena, /AULA EM ANDAMENTO/);
  assert.match(cta, /SESSÃO EM ANDAMENTO/);
  assert.match(arena, /arenaCta.eyebrow/);
  assert.match(cta, /buttonLabel: "Retomar sessão"/);
  assert.doesNotMatch(cta, /Retomar a sessão atual/);
});
