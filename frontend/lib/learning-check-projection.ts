import type { LearningCheckProjectorState } from "./learning-check-api";

export type ProjectedCheckOption = {
  key: string;
  letter: string;
  label: string;
  /** Present only after the teacher reveals. */
  count: number | null;
  percent: number | null;
  correct: boolean;
};

/**
 * v0.12.7 (R-1): options of the formative check for the projector, in author
 * order. Counts, percentages and the correct option exist only once the server
 * marks the results public — the client never infers them earlier.
 */
export function projectedCheckOptions(state: LearningCheckProjectorState): ProjectedCheckOption[] {
  const revealed = state.resultsVisiblePublicly && state.choiceDistribution !== null;
  const total = revealed
    ? Object.values(state.choiceDistribution ?? {}).reduce((sum, value) => sum + value, 0)
    : 0;
  return [...state.options]
    .sort((a, b) => a.position - b.position)
    .map((option, index) => {
      const count = revealed ? state.choiceDistribution?.[option.key] ?? 0 : null;
      return {
        key: option.key,
        letter: String.fromCharCode(65 + index),
        label: option.label,
        count,
        percent: count === null ? null : total > 0 ? Math.round((count / total) * 100) : 0,
        correct: revealed && state.correctOptionKey === option.key,
      };
    });
}

/** A check is shown only once opened; a merely prepared one stays private. */
export function learningCheckIsProjectable(state: LearningCheckProjectorState | null | undefined) {
  return Boolean(state?.runId && state.prompt && state.status && state.status !== "CREATED");
}
