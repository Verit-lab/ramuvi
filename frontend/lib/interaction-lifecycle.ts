import type { QuizStatus } from "./quiz-api";

/**
 * v0.12.6 (I6): the conceptual phase shown for a live interaction, shared by
 * the teacher panels and the projector so both always describe the same round
 * the same way. Pure mapping only — no state machine, no component.
 *
 * Learning Check intentionally keeps its own, more granular labels
 * (PREPARADA, RESPOSTAS BLOQUEADAS, CORREÇÃO REVELADA) in LearningCheckPanel.
 */
export type InteractionPhase = "PREPARAR" | "AO VIVO" | "RESULTADO" | "ENCERRADO";

export function quizPhase(status: QuizStatus | string): InteractionPhase {
  if (status === "READY") return "PREPARAR";
  if (status === "OPEN") return "AO VIVO";
  if (status === "LOCKED" || status === "REVEALED") return "RESULTADO";
  return "ENCERRADO";
}

export function pollPhase(status: string): InteractionPhase {
  if (status === "OPEN") return "AO VIVO";
  if (status === "REVEALED") return "RESULTADO";
  return "ENCERRADO";
}

export function wordCloudPhase(status: string): InteractionPhase {
  if (status === "COLLECTING") return "AO VIVO";
  if (status === "REVEALED") return "RESULTADO";
  return "ENCERRADO";
}

/** Boss Battle has no stored status: it is derived from the remaining HP. */
export function bossPhase(boss: { currentHp: number } | null | undefined): Exclude<InteractionPhase, "ENCERRADO"> {
  if (!boss) return "PREPARAR";
  return boss.currentHp === 0 ? "RESULTADO" : "AO VIVO";
}
