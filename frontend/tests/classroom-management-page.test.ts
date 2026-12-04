import { componentBlock, readTeacherAppSource } from "./support/teacher-source";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const arena = readTeacherAppSource();

test("classroom management is a dedicated application view", () => {
  assert.match(arena, /"classroom-settings"/);
  assert.match(arena, /function ClassroomManagementPage/);
  assert.match(arena, /Gerenciar turma/);
  assert.doesNotMatch(arena, /function ClassroomEditModal/);
});

test("classroom management no longer duplicates students", () => {
  const block = componentBlock(arena, "ClassroomManagementPage");
  assert.match(block, /Gerenciar turma/);
  assert.doesNotMatch(block, /StudentManager/);
  assert.doesNotMatch(block, /modal-tabs/);
});

test("management page has a responsive settings navigation and independent danger section", () => {
  assert.match(arena, /management-navigation/);
  assert.match(readFileSync(resolve(process.cwd(), "styles/teach-mobile.css"), "utf8"), /grid-template-columns:minmax\(0,240px\) minmax\(0,1fr\)/);
  assert.match(arena, /Seções das configurações da turma/);
  assert.match(arena, /classroom-settings-danger/);
  assert.match(arena, /ZONA DE RISCO/);
});
