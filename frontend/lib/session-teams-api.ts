import { apiRequest } from "./http/client";

export const TEAM_COLORS = ["petroleo", "ouro", "coral", "violeta", "ceu", "oliva"] as const;
export const TEAM_SHAPES = ["circulo", "quadrado", "triangulo", "losango", "hexagono", "estrela"] as const;
export type TeamColor = typeof TEAM_COLORS[number];
export type TeamShape = typeof TEAM_SHAPES[number];
export type SessionTeam = {
  id: string; name: string; colorKey: TeamColor; shapeKey: TeamShape; position: number; studentIds: string[];
};
export type TeamIdentityInput = Pick<SessionTeam, "name" | "colorKey" | "shapeKey">;
const path = (sessionId: string) => `/api/sessions/${encodeURIComponent(sessionId)}/teams`;
export function fetchSessionTeams(sessionId: string, signal?: AbortSignal) {
  return apiRequest<SessionTeam[]>(path(sessionId), { signal }, { errorMessage: "Não foi possível carregar as equipes." });
}
export function updateSessionTeam(sessionId: string, teamId: string, input: TeamIdentityInput) {
  return apiRequest<SessionTeam>(`${path(sessionId)}/${encodeURIComponent(teamId)}`,
    { method: "PATCH", body: JSON.stringify(input) }, { errorMessage: "Não foi possível salvar a equipe." });
}
/** Never label an unsaved or mismatched composition with a persisted identity. */
export function matchingTeam(teams: SessionTeam[], members: string[]) {
  if (new Set(members).size !== members.length) return undefined;
  return teams.find(team => team.studentIds.length === members.length && members.every(id => team.studentIds.includes(id)));
}
