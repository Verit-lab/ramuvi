import type { LiveStageState } from "./live-stage-api";
import type { PublicRankingState } from "./ranking-api";
import type { PollParticipantState, PollState } from "./poll-api";
import type { QuizParticipantState, QuizState } from "./quiz-api";
import type { LearningCheckParticipantState, LearningCheckProjectorState } from "./learning-check-api";
import type { TimerState } from "./timer-api";
import type { WordCloudParticipantState, WordCloudState } from "./word-cloud-api";

export type PublicBuzzerPress = {
  position: number;
  displayName: string;
  receivedAt: string;
};

export type PublicBuzzerState = {
  status: "IDLE" | "OPEN" | "CLOSED";
  roundId?: string | null;
  openedAt?: string | null;
  closedAt?: string | null;
  presses: PublicBuzzerPress[];
};

export type BuzzerParticipantState = {
  roundId?: string | null;
  position?: number | null;
};

export type PublicBossState = {
  name: string;
  maxHp: number;
  currentHp: number;
};

export type PublicRuntimeSnapshot = {
  stage: LiveStageState;
  buzzer: PublicBuzzerState;
  timer: TimerState;
  wordCloud: WordCloudState;
  poll: PollState;
  quiz: QuizState;
  boss?: PublicBossState | null;
  ranking: PublicRankingState;
  /** v0.12.7 (R-1), additive; absent from older servers. */
  learningCheck?: LearningCheckProjectorState | null;
};

/** Private, session-scoped view. Missing = old server or feature disabled. */
export type OwnTeamState = {
  sessionId: string;
  team: { name: string; colorKey: string; shapeKey: string; score: number } | null;
};

export type ParticipantRuntimeSnapshot = PublicRuntimeSnapshot & {
  ownTeam?: OwnTeamState | null;
  buzzerParticipant: BuzzerParticipantState;
  wordCloudParticipant: WordCloudParticipantState;
  pollParticipant: PollParticipantState;
  quizParticipant: QuizParticipantState;
  learningCheckParticipant: LearningCheckParticipantState;
};

export function reconnectDelayMs(attempt: number) {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(10_000, 1_000 * (2 ** Math.min(safeAttempt, 4)));
}
