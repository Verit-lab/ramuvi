import assert from "node:assert/strict";
import test from "node:test";
import { buildClassroomRoster, filterRoster } from "../lib/classroom-roster";
import type { ArenaData } from "../lib/types";

type Data = Pick<ArenaData, "enrollments" | "students" | "scoreEvents">;

const student = (id: string, name: string, extra: Record<string, unknown> = {}) =>
  ({ id, name, nickname: "", email: "", active: true, ...extra }) as unknown as Data["students"][number];
const enrollment = (id: string, classroomId: string, studentId: string, active = true, preferredName = "") =>
  ({ id, classroomId, studentId, active, preferredName }) as unknown as Data["enrollments"][number];
const score = (id: string, classroomId: string, studentId: string, points: number) =>
  ({ id, classroomId, studentId, points, category: "QUESTION" }) as unknown as Data["scoreEvents"][number];

const data: Data = {
  students: [student("s1", "Bruna", { email: "bruna@x.org" }), student("s2", "Ana"), student("s3", "Caio")],
  enrollments: [
    enrollment("e1", "c1", "s1"),
    enrollment("e2", "c1", "s2", false, "Aninha"),
    enrollment("e3", "c2", "s3"),
    enrollment("e4", "c1", "ghost"),
  ],
  scoreEvents: [score("x1", "c1", "s1", 10), score("x2", "c1", "s1", -15), score("x3", "c2", "s1", 100), score("x4", "c2", "s3", 5)],
};

test("roster: escopo da turma, ordena por nome e ignora matrícula órfã", () => {
  const rows = buildClassroomRoster(data, "c1");
  assert.deepEqual(rows.map((r) => r.student.id), ["s2", "s1"]);
});

test("roster: XP é soma exata da turma, com negativos e zero", () => {
  const rows = buildClassroomRoster(data, "c1");
  assert.equal(rows.find((r) => r.student.id === "s1")?.xp, -5);
  assert.equal(rows.find((r) => r.student.id === "s2")?.xp, 0);
});

test("roster: filtro de status e busca combinados", () => {
  const rows = buildClassroomRoster(data, "c1");
  assert.equal(filterRoster(rows, "", "all").length, 2);
  assert.deepEqual(filterRoster(rows, "", "active").map((r) => r.student.id), ["s1"]);
  assert.deepEqual(filterRoster(rows, "", "inactive").map((r) => r.student.id), ["s2"]);
  assert.deepEqual(filterRoster(rows, " ANINHA ", "all").map((r) => r.student.id), ["s2"]);
  assert.deepEqual(filterRoster(rows, "bruna@x", "inactive"), []);
});

test("roster: turma vazia", () => {
  assert.deepEqual(buildClassroomRoster(data, "c9"), []);
});
