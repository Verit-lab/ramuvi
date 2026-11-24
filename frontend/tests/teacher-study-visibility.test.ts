import assert from "node:assert/strict";
import test from "node:test";
import { teacherStudyVisibilityWarning } from "../lib/teacher-study-visibility";

const classroom = (enabled: boolean, active = true) =>
  ({ name: "Banco de Dados", studentStudyAccessEnabled: enabled, active });

test("R-03: Jornada publicada, mas oculta para alunos, gera alerta correto", () => {
  const result = teacherStudyVisibilityWarning(classroom(false), [
    { status: "DRAFT" }, { status: "PUBLISHED" }, { status: "ARCHIVED" }, { status: "PUBLISHED" },
  ]);
  assert.deepEqual(result, { publishedCount: 2, classroomName: "Banco de Dados" });
});

test("R-03: sem Jornada publicada, sem alerta (não inferir publicação)", () => {
  assert.equal(teacherStudyVisibilityWarning(classroom(false), [
    { status: "DRAFT" }, { status: "ARCHIVED" },
  ]), null);
});

test("R-03: turma com estudos ligados ou arquivada não exibe alerta", () => {
  assert.equal(teacherStudyVisibilityWarning(classroom(true), [{ status: "PUBLISHED" }]), null);
  assert.equal(teacherStudyVisibilityWarning(classroom(false, false), [{ status: "PUBLISHED" }]), null);
});

test("R-03: sem Jornadas não gera falso aviso", () => {
  assert.equal(teacherStudyVisibilityWarning(classroom(false), []), null);
});
