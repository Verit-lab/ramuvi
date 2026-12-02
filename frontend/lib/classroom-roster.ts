import type { ArenaData } from "./types";

type Enrollment = ArenaData["enrollments"][number];
type Student = ArenaData["students"][number];

export type RosterStatusFilter = "all" | "active" | "inactive";

export type RosterRow = {
  enrollment: Enrollment;
  student: Student;
  /** Soma exata dos ScoreEvents da turma (inclui negativos). Não é progresso curricular. */
  xp: number;
};

/** Junta matrículas da turma com alunos e XP acumulado em uma passada; ignora matrícula órfã. */
export function buildClassroomRoster(
  data: Pick<ArenaData, "enrollments" | "students" | "scoreEvents">,
  classroomId: string,
): RosterRow[] {
  const studentsById = new Map(data.students.map((student) => [student.id, student]));
  const xpByStudent = new Map<string, number>();
  for (const event of data.scoreEvents) {
    if (event.classroomId !== classroomId) continue;
    xpByStudent.set(event.studentId, (xpByStudent.get(event.studentId) ?? 0) + event.points);
  }
  const rows: RosterRow[] = [];
  for (const enrollment of data.enrollments) {
    if (enrollment.classroomId !== classroomId) continue;
    const student = studentsById.get(enrollment.studentId);
    if (!student) continue;
    rows.push({ enrollment, student, xp: xpByStudent.get(student.id) ?? 0 });
  }
  return rows.sort((a, b) => a.student.name.localeCompare(b.student.name));
}

export function filterRoster(rows: RosterRow[], query: string, status: RosterStatusFilter): RosterRow[] {
  const normalized = query.trim().toLocaleLowerCase("pt-BR");
  return rows.filter(({ student, enrollment }) => {
    if (status === "active" && !enrollment.active) return false;
    if (status === "inactive" && enrollment.active) return false;
    if (!normalized) return true;
    return [student.name, student.nickname, enrollment.preferredName, student.email].some((value) =>
      value?.toLocaleLowerCase("pt-BR").includes(normalized),
    );
  });
}
