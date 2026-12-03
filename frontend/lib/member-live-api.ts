import { apiFetch } from "./auth-api";
import type { StudentJoinAccess } from "./realtime-api";

export type MemberLiveClass = {
  sessionId: string;
  classroomId: string;
  classroomName: string;
  sessionTitle: string;
  startedAt: string;
};

/** Participant access of ONE session, the same shape the /join runtime already restores. */
export type MemberJoinAccess = StudentJoinAccess;

export class MemberLiveError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "MemberLiveError";
  }
}

/** ADR-0076 D4: discovery comes from the verified account; no code, no device token. */
export async function fetchMemberLiveClasses(): Promise<MemberLiveClass[]> {
  const response = await apiFetch("/api/student-account/live-sessions");
  if (!response.ok) {
    throw new MemberLiveError("Não foi possível consultar suas sessões da Arena.", response.status);
  }
  return (await response.json()) as MemberLiveClass[];
}

/**
 * Enters through the verified account. The token is never placed in guest storage or the URL.
 */
export async function requestMemberLiveAccess(sessionId: string): Promise<MemberJoinAccess> {
  const response = await apiFetch(`/api/student-account/live-sessions/${encodeURIComponent(sessionId)}/join`, {
    method: "POST",
    body: "{}",
  });
  if (response.status === 404) {
    throw new MemberLiveError("Esta sessão foi encerrada ou não está mais disponível para sua conta.", 404);
  }
  if (!response.ok) {
    throw new MemberLiveError("Não foi possível participar da sessão. Tente novamente.", response.status);
  }
  const access = (await response.json()) as MemberJoinAccess;
  if (access.sessionId !== sessionId || !access.studentId || !access.token || !access.code || !(Date.parse(access.expiresAt) > Date.now())) {
    throw new MemberLiveError("A resposta de ingresso não corresponde à sessão solicitada.", 502);
  }
  return access;
}

// Ephemeral handoff across Next client-side navigation. Reload never restores a
// guest token: the verified account must explicitly request a fresh access.
let pending: { access: MemberJoinAccess; expiresAt: number } | null = null;
export async function joinMemberLiveClass(sessionId: string): Promise<string> {
  pending = null;
  const access = await requestMemberLiveAccess(sessionId);
  pending = { access, expiresAt: Date.now() + 30_000 };
  return "/learn/live/" + encodeURIComponent(sessionId);
}
export function takeMemberAccess(sessionId: string, studentId: string | null): MemberJoinAccess | null {
  const current = pending;
  pending = null;
  return current && current.expiresAt > Date.now() && current.access.sessionId === sessionId
    && current.access.studentId === studentId && Date.parse(current.access.expiresAt) > Date.now()
    ? current.access : null;
}
