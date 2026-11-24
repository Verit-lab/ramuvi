import type { QuizStatus } from "./quiz-api";
import type { InteractionRunStatus } from "./learning-check-api";

/**
 * v0.12.6 (D12-DYN-01): one teacher entry, two pedagogical modes over the
 * existing domains. Nothing here changes the Quiz runtime nor InteractionRun.
 *  - "quiz": competitive Quiz, questions from the Activity, XP on lock (ADR-0037).
 *  - "learning-check": formative check tied to a learning target, Evidence, no XP (ADR-0049).
 */
export type QuizMode = "quiz" | "learning-check";

/** Students can see the round (opened and not closed yet). */
export function quizRoundInProgress(status: QuizStatus | null | undefined) {
  return status === "OPEN" || status === "LOCKED" || status === "REVEALED";
}

export function learningCheckInProgress(status: InteractionRunStatus | null | undefined) {
  return status === "ACTIVE";
}

/**
 * Which mode the single "Quiz" entry opens. Re-selecting the entry keeps the
 * mode already on screen; otherwise it opens where a round is running, so a
 * live formative check is never hidden behind the competitive mode.
 */
export function quizEntryMode({ current, quizInProgress, checkInProgress }: {
  current: QuizMode | null;
  quizInProgress: boolean;
  checkInProgress: boolean;
}): QuizMode {
  if (current) return current;
  return checkInProgress && !quizInProgress ? "learning-check" : "quiz";
}
