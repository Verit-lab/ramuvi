import { apiRequest } from "./http/client";
import { HttpApiError } from "./http/errors";

export type RankingLimit = "TOP_5" | "ALL";

/** ADR-0099. Ausente quando APP_SESSION_TEAMS_ENABLED está desligada (payload anterior). */
export type RankingMode = "TEAMS" | "INDIVIDUAL" | "OFF";

export type RankingPresentation = {
  visible: boolean;
  anonymized: boolean;
  limit: RankingLimit;
  mode?: RankingMode;
};

/** Visão do professor. `projectable` é falso com menos de 2 membros. */
export type RankingTeamEntry = {
  teamId: string;
  name: string;
  colorKey: string;
  shapeKey: string;
  score: number;
  position: number;
  memberCount: number;
  hasScoreEvents: boolean;
  projectable: boolean;
};

/** Visão pública: nunca traz membros, ids nem contagem. */
export type PublicRankingTeamEntry = {
  position: number;
  name: string;
  colorKey: string;
  shapeKey: string;
  score: number;
};

export type RankingEntry = {
  participantId: string;
  studentId: string;
  fullName: string;
  displayName: string;
  score: number;
  position: number;
  hasScoreEvents: boolean;
  present: boolean;
  connected: boolean;
};

export type SessionRankingState = {
  sessionId: string;
  presentation: RankingPresentation;
  hasScoreEvents: boolean;
  scoredParticipantCount: number;
  entries: RankingEntry[];
  generatedAt: string;
  teams?: RankingTeamEntry[];
};

export type PublicRankingEntry = {
  position: number;
  displayName: string;
  score: number;
};

export type PublicRankingState = {
  sessionId: string;
  visible: boolean;
  anonymized: boolean;
  limit: RankingLimit;
  hasScoreEvents: boolean;
  scoredParticipantCount: number;
  entries: PublicRankingEntry[];
  generatedAt: string;
  mode?: RankingMode;
  teams?: PublicRankingTeamEntry[];
};

export type RankingPresentationInput = {
  visible?: boolean;
  anonymized?: boolean;
  limit?: RankingLimit;
  mode?: RankingMode;
};

export class RankingApiError extends HttpApiError {
  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message, status, fields);
    this.name = "RankingApiError";
  }
}

function rankingRequest<T>(path: string, init?: RequestInit): Promise<T> {
  return apiRequest<T>(path, init, {
    errorMessage: (status) => `Falha na API de ranking (${status}).`,
    errorFactory: (message, status) => new RankingApiError(message, status),
  });
}

export function emptyPublicRankingState(sessionId = ""): PublicRankingState {
  return {
    sessionId,
    visible: false,
    anonymized: true,
    limit: "TOP_5",
    hasScoreEvents: false,
    scoredParticipantCount: 0,
    entries: [],
    generatedAt: new Date(0).toISOString(),
  };
}

export function fetchSessionRanking(sessionId: string) {
  return rankingRequest<SessionRankingState>(`/api/sessions/${sessionId}/ranking`);
}

export function updateRankingPresentation(
  sessionId: string,
  input: RankingPresentationInput,
) {
  return rankingRequest<SessionRankingState>(
    `/api/sessions/${sessionId}/ranking/presentation`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
}


/** Ignore delayed after-commit events within the same session. Reconnection replaces
 * state from a fresh authoritative snapshot; this is not a distributed sequence. */
export function reconcileRankingState<T extends {sessionId: string; generatedAt: string}>(previous: T, next: T): T {
  if (previous.sessionId !== next.sessionId) return next;
  const before = Date.parse(previous.generatedAt), after = Date.parse(next.generatedAt);
  if (!Number.isFinite(before) || !Number.isFinite(after)) return next;
  if (after !== before) return after < before ? previous : next;
  // Java Instant can carry nanoseconds; Date.parse truncates them.
  const fraction = (value: string) => (value.match(/\.(\d+)Z$/)?.[1] ?? "").padEnd(9, "0").slice(0, 9);
  return fraction(next.generatedAt) < fraction(previous.generatedAt) ? previous : next;
}
