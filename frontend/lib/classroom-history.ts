import type { ScoreEvent, ScoreCategory } from "./types";
import type { SessionEvent, SessionEventType } from "./session-event-api";

export type HistoryFilter = "all" | "xp" | "actions";
export type HistoryEntry =
  | { kind: "xp"; key: string; occurredAt: string; title: string; detail: string; category: string; score: ScoreEvent; studentName: string }
  | { kind: "actions"; key: string; occurredAt: string; title: string; detail: string; category: string; operation: SessionEvent };

function operationalCategory(type: SessionEventType) {
  if (type.startsWith("SESSION_")) return "Sessão";
  if (type.startsWith("ARENA_") || type.startsWith("FLOW_")) return "Condução";
  if (type.startsWith("TIMER_")) return "Tempo";
  if (type === "GROUPS_ORGANIZED") return "Organização";
  return "Dinâmica";
}

const SCORE_CATEGORY_LABEL: Record<ScoreCategory, string> = {
  QUESTION: "Questão", DEBUG: "Depuração", CHALLENGE: "Desafio", SUBMISSION: "Entrega",
  COLLABORATION: "Colaboração", BONUS: "Bônus", ADJUSTMENT: "Ajuste",
};
const DRAW_OUTCOME_LABEL: Record<string, string> = {
  CONFIRMED: "Participação confirmada", PASSED: "Vez passada", VOIDED: "Anulado", PENDING: "Pendente",
};
function operationalTitle(operation: SessionEvent) {
  // Translate only the known server-generated draw message, never arbitrary content.
  const match = /^Sorteio encerrado: (CONFIRMED|PASSED|VOIDED|PENDING)$/.exec(operation.summary);
  return match ? "Sorteio encerrado: " + DRAW_OUTCOME_LABEL[match[1]] : operation.summary;
}

/** A read-only projection: XP keeps its own auditable reversal contract. */
export function mergeClassroomHistory(
  scoreEvents: readonly ScoreEvent[],
  operationalEvents: readonly SessionEvent[],
  names: ReadonlyMap<string, string>,
): HistoryEntry[] {
  const xp: HistoryEntry[] = scoreEvents.map((score) => ({
    kind: "xp", key: `xp:${score.id}`, occurredAt: score.createdAt,
    title: names.get(score.studentId) ?? "Aluno removido",
    detail: score.description,
    category: score.reversalOf ? "Reversão" : score.reversed ? "Revertido" : SCORE_CATEGORY_LABEL[score.category] ?? score.category,
    score, studentName: names.get(score.studentId) ?? "Aluno removido",
  }));
  const operations: HistoryEntry[] = operationalEvents.map((operation) => ({
    kind: "actions", key: `action:${operation.id}`, occurredAt: operation.occurredAt,
    title: operationalTitle(operation),
    detail: `${operation.sessionTitle} · ${operation.actor === "TEACHER" ? "Professor" : "Sistema"}`,
    category: operationalCategory(operation.eventType),
    operation,
  }));
  return [...xp, ...operations].sort((a, b) => {
    const delta = new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
    return (Number.isNaN(delta) ? 0 : delta) || a.key.localeCompare(b.key);
  });
}

/**
 * v0.12.7 (R-3): poll events recorded before the rename say "Votação"; newer ones
 * say "Enquete". Persisted history is never rewritten, so search finds both terms.
 */
function pollSearchAlias(eventType: string) {
  return eventType.startsWith("POLL_") ? " enquete votação" : "";
}

export function filterClassroomHistory(entries: readonly HistoryEntry[], filter: HistoryFilter, query: string): HistoryEntry[] {
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  return entries.filter((entry) =>
    (filter === "all" || entry.kind === filter) &&
    (!needle || `${entry.title} ${entry.detail} ${entry.category} ${entry.kind === "xp" ? entry.score.points + " XP " + entry.score.category : `${entry.operation.eventType} ${entry.operation.summary}${pollSearchAlias(entry.operation.eventType)}`}`
      .toLocaleLowerCase("pt-BR").includes(needle)),
  );
}
