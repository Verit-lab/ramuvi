import type { QuizStatus } from "./quiz-api";

/**
 * v0.12.6 (I6): the conceptual phase shown for a live interaction, shared by
 * the teacher panels and the projector so both always describe the same round
 * the same way. Pure mapping only — no state machine, no component.
 *
 * Learning Check intentionally keeps its own, more granular labels
 * (PREPARADA, RESPOSTAS BLOQUEADAS, CORREÇÃO REVELADA): see learningCheckPhase.
 */
export type InteractionPhase = "PREPARAR" | "EM ANDAMENTO" | "RESULTADO" | "ENCERRADO";

export function quizPhase(status: QuizStatus | string): InteractionPhase {
  if (status === "READY") return "PREPARAR";
  if (status === "OPEN") return "EM ANDAMENTO";
  if (status === "LOCKED" || status === "REVEALED") return "RESULTADO";
  return "ENCERRADO";
}

export function pollPhase(status: string): InteractionPhase {
  if (status === "OPEN") return "EM ANDAMENTO";
  if (status === "REVEALED") return "RESULTADO";
  return "ENCERRADO";
}

export function wordCloudPhase(status: string): InteractionPhase {
  if (status === "COLLECTING") return "EM ANDAMENTO";
  if (status === "REVEALED") return "RESULTADO";
  return "ENCERRADO";
}

/** Boss Battle has no stored status: it is derived from the remaining HP. */
export function bossPhase(boss: { currentHp: number } | null | undefined): Exclude<InteractionPhase, "ENCERRADO"> {
  if (!boss) return "PREPARAR";
  return boss.currentHp === 0 ? "RESULTADO" : "EM ANDAMENTO";
}

export type LearningCheckPhase =
  | "PREPARAR" | "PREPARADA" | "EM ANDAMENTO" | "RESPOSTAS BLOQUEADAS" | "CORREÇÃO REVELADA" | "ENCERRADA";

/**
 * Formative check phase, shared by the teacher panel and (v0.12.7, R-1) the
 * projector. "ENCERRADA" agrees with "verificação".
 */
export function learningCheckPhase(run: {
  status: string;
  acceptsResponses: boolean;
  resultsVisiblePublicly: boolean;
} | null | undefined): LearningCheckPhase {
  if (!run) return "PREPARAR";
  if (run.status === "CREATED") return "PREPARADA";
  if (run.status === "CLOSED") return "ENCERRADA";
  if (run.resultsVisiblePublicly) return "CORREÇÃO REVELADA";
  if (!run.acceptsResponses) return "RESPOSTAS BLOQUEADAS";
  return "EM ANDAMENTO";
}
