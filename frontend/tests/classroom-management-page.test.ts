import { componentBlock, readTeacherAppSource } from "./support/teacher-source";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const arena = readTeacherAppSource();
const css = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");

test("classroom management is a dedicated application view", () => {
  assert.match(arena, /"classroom-settings"/);
  assert.match(arena, /function ClassroomManagementPage/);
  assert.match(arena, /GERENCIAR TURMA/);
  assert.doesNotMatch(arena, /function ClassroomEditModal/);
});

test("classroom management no longer duplicates students", () => {
  const block = componentBlock(arena, "ClassroomManagementPage");
  assert.match(block, /GERENCIAR TURMA/);
  assert.doesNotMatch(block, /StudentManager/);
  assert.doesNotMatch(block, /modal-tabs/);
});

test("management page has a responsive settings navigation and independent danger section", () => {
  assert.match(css, /\.classroom-settings-navigation/);
  assert.match(css, /grid-template-columns:\s*clamp\(200px, 17vw, 240px\) minmax\(0, 1fr\)/);
  assert.match(arena, /Seções das configurações da turma/);
  assert.match(arena, /classroom-settings-danger/);
  assert.match(arena, /ZONA DE RISCO/);
});
