import { apiFetch } from "./auth-api";

/**
 * ADR-0074 teacher client. The link token exists only in the POST responses (issue and,
 * v0.12.4 R-08, explicit reveal) and in ephemeral React state; it is never persisted in the
 * browser (no web storage, cookie or URL) and never returned by status/list endpoints.
 */
export const JOIN_LINK_FRAGMENT = "ingresso";
const TOKEN = /^[A-Z2-7]{32}$/;

export type JoinLinkCapabilities = { classroomJoinLinksEnabled: boolean; autoEmailLinkEnabled: boolean };
export type JoinLinkStatus = {
  active: boolean;
  createdAt: string | null;
  expiresAt: string | null;
  expired: boolean;
  requiresApproval: boolean;
  acceptedCount: number;
  lastAcceptedAt: string | null;
  pendingRequests: number;
  /** R-08: the open link can be shown again via revealJoinLink (only a boolean, never the secret). */
  recoverable?: boolean;
};
export type IssuedJoinLink = { token: string; path: string; expiresAt: string; requiresApproval: boolean };
export type JoinRequestReason = "APPROVAL_REQUIRED" | "POSSIBLE_DUPLICATE" | "EMAIL_REVIEW";
export type PendingJoinRequest = {
  requestId: string;
  reason: JoinRequestReason;
  displayName: string;
  verifiedEmail: string | null;
  createdAt: string;
  accountAlreadyLinked: boolean;
  emailMatchStudentId: string | null;
};
export type JoinLinkCandidate = {
  studentId: string;
  name: string;
  registration: string | null;
  preferredName: string | null;
  hasEmail: boolean;
};
export type JoinReviewQueue = { requests: PendingJoinRequest[]; candidates: JoinLinkCandidate[] };

export async function fetchJoinLinkCapabilities(): Promise<JoinLinkCapabilities> {
  const response = await apiFetch("/api/student-account-invitations/capabilities");
  if (!response.ok) return { classroomJoinLinksEnabled: false, autoEmailLinkEnabled: false };
  const view = (await response.json()) as Partial<JoinLinkCapabilities>;
  return {
    classroomJoinLinksEnabled: view.classroomJoinLinksEnabled === true,
    autoEmailLinkEnabled: view.autoEmailLinkEnabled === true,
  };
}

async function fail(response: Response, fallback: string): Promise<never> {
  let message = fallback;
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && body.message) message = body.message;
  } catch { /* keep fallback */ }
  throw new Error(response.status === 404 ? "O link de ingresso não está habilitado nesta instalação." : message);
}

const base = (classroomId: string) => `/api/classrooms/${encodeURIComponent(classroomId)}`;

export async function fetchJoinLinkStatus(classroomId: string): Promise<JoinLinkStatus> {
  const response = await apiFetch(`${base(classroomId)}/join-link`);
  if (!response.ok) return fail(response, "Não foi possível consultar o link de ingresso.");
  return (await response.json()) as JoinLinkStatus;
}

export async function issueJoinLink(classroomId: string, validDays: number, requiresApproval: boolean): Promise<IssuedJoinLink> {
  const response = await apiFetch(`${base(classroomId)}/join-link`, {
    method: "POST",
    body: JSON.stringify({ validDays, requiresApproval }),
  });
  if (!response.ok) return fail(response, "Não foi possível gerar o link de ingresso.");
  return validIssued(await response.json());
}

function validIssued(body: unknown): IssuedJoinLink {
  const issued = body as IssuedJoinLink;
  if (!issued || typeof issued.token !== "string" || !TOKEN.test(issued.token)
    || issued.path !== `/learn?account=1#${JOIN_LINK_FRAGMENT}=${issued.token}`) {
    throw new Error("A API retornou um link de ingresso inválido.");
  }
  return issued;
}

export type JoinLinkRevealRefusal = "NO_ACTIVE_LINK" | "EXPIRED" | "NOT_RECOVERABLE" | "CLASSROOM_INACTIVE";

/** Typed refusal so the UI can tell "generate a new link" apart from transient failures. */
export class JoinLinkRevealError extends Error {
  constructor(readonly code: JoinLinkRevealRefusal | null, message: string) {
    super(message);
    this.name = "JoinLinkRevealError";
  }
}

const REVEAL_REFUSALS: Record<number, JoinLinkRevealRefusal> = { 404: "NO_ACTIVE_LINK", 409: "NOT_RECOVERABLE", 410: "EXPIRED" };
const REVEAL_CODES = new Set<string>(["NO_ACTIVE_LINK", "EXPIRED", "NOT_RECOVERABLE", "CLASSROOM_INACTIVE"]);

/**
 * R-08: explicit teacher action only (never on mount or polling). POST + CSRF, no token in
 * the URL, no HTTP cache. The caller keeps the result only in React state.
 */
export async function revealJoinLink(classroomId: string): Promise<IssuedJoinLink> {
  const response = await apiFetch(`${base(classroomId)}/join-link/reveal`, {
    method: "POST",
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (response.ok) return validIssued(await response.json());
  let code: JoinLinkRevealRefusal | null = REVEAL_REFUSALS[response.status] ?? null;
  let message = code
    ? "Este link não pode ser exibido novamente. Gere um novo link para compartilhar."
    : "Não foi possível recuperar o link agora. Tente novamente.";
  try {
    const body = (await response.json()) as { code?: unknown; message?: unknown };
    if (code && typeof body.code === "string" && REVEAL_CODES.has(body.code)) code = body.code as JoinLinkRevealRefusal;
    if (code && typeof body.message === "string" && body.message) message = body.message;
  } catch { /* keep defaults */ }
  if (response.status === 403) message = "Sua sessão não permite recuperar este link. Entre novamente.";
  throw new JoinLinkRevealError(code, message);
}

/** Absolute URL; the secret travels in the fragment, which browsers never send to servers. */
export function joinLinkUrl(origin: string, issued: IssuedJoinLink): string {
  return new URL(issued.path, origin).toString();
}

export async function setJoinLinkApproval(classroomId: string, requiresApproval: boolean): Promise<JoinLinkStatus> {
  const response = await apiFetch(`${base(classroomId)}/join-link`, {
    method: "PATCH",
    body: JSON.stringify({ requiresApproval }),
  });
  if (!response.ok) return fail(response, "Não foi possível alterar a aprovação.");
  return (await response.json()) as JoinLinkStatus;
}

export async function revokeJoinLink(classroomId: string): Promise<void> {
  const response = await apiFetch(`${base(classroomId)}/join-link`, { method: "DELETE" });
  if (!response.ok) return fail(response, "Não foi possível revogar o link.");
}

export async function fetchJoinReviewQueue(classroomId: string): Promise<JoinReviewQueue> {
  const response = await apiFetch(`${base(classroomId)}/join-requests`);
  if (!response.ok) return fail(response, "Não foi possível consultar os pedidos de ingresso.");
  return (await response.json()) as JoinReviewQueue;
}

export type JoinApprovalDecision = { mode: "CREATE_NEW" } | { mode: "LINK_EXISTING"; studentId: string };

/**
 * Single approval rule shared by every queue view: the teacher's explicit choice wins,
 * otherwise only the backend e-mail match is suggested. A name alone never selects a record.
 * An explicit empty choice ("Cadastro novo") overrides the e-mail suggestion.
 */
export function joinApprovalDecision(
  request: Pick<PendingJoinRequest, "emailMatchStudentId">,
  explicitChoice: string | undefined,
): JoinApprovalDecision {
  const selected = explicitChoice ?? request.emailMatchStudentId ?? "";
  return selected ? { mode: "LINK_EXISTING", studentId: selected } : { mode: "CREATE_NEW" };
}

export async function approveJoinRequest(
  classroomId: string, requestId: string, decision: JoinApprovalDecision,
): Promise<void> {
  const response = await apiFetch(`${base(classroomId)}/join-requests/${encodeURIComponent(requestId)}/approve`, {
    method: "POST",
    body: JSON.stringify(decision),
  });
  if (!response.ok) return fail(response, "Não foi possível aprovar o pedido.");
}

export async function rejectJoinRequest(classroomId: string, requestId: string): Promise<void> {
  const response = await apiFetch(`${base(classroomId)}/join-requests/${encodeURIComponent(requestId)}/reject`, {
    method: "POST",
    body: "{}",
  });
  if (!response.ok) return fail(response, "Não foi possível recusar o pedido.");
}
