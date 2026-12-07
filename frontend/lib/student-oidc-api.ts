import { apiFetch } from "./auth-api";

// A non-secret browser hint prevents an expired or revoked verified session from
// silently reusing a different student's remembered device claim.
// This is a UI boundary, NOT proof of identity or an authorization credential.
const observedAccountKey = "ramuvi:student-account-observed";
// Distinguish intentional logout from a revoked/expired account without removing
// the verified-identity boundary that blocks implicit device-token fallback.
const signedOutAccountKey = "ramuvi:student-account-signed-out";

// In-memory revision fencing: a session lookup started before logout must not
// mark the old identity as authenticated after the logout POST commits.
let studentSessionEpoch = 0;

export function studentAccountWasSignedOut(): boolean {
  try { return window.localStorage.getItem(signedOutAccountKey) === "1"; }
  catch { return false; }
}

/** A fresh OIDC sign-in must be an explicit user action after logout.
 * Retain the observed-account hint until the provider proves the new session.
 */
export function beginStudentOidcLogin(): void {
  try { window.localStorage.removeItem(signedOutAccountKey); }
  catch { /* storage restricted: backend OIDC still requires authentication */ }
}

function accountWasObserved(): boolean {
  try { return window.localStorage.getItem(observedAccountKey) === "1"; }
  catch { return false; }
}

function markAccountObserved(): void {
  try {
    window.localStorage.setItem(observedAccountKey, "1");
    window.localStorage.removeItem(signedOutAccountKey);
  } catch { /* storage may be restricted; backend authorization remains authoritative */ }
}

export function leaveStudentAccountMode(): void {
  try {
    window.localStorage.removeItem(observedAccountKey);
    window.localStorage.removeItem(signedOutAccountKey);
  } catch { /* browser storage may be restricted */ }
}

export class StudentAccountSessionUnavailable extends Error {
  constructor() {
    super("Sua sessão de conta foi encerrada ou revogada. Entre novamente ou escolha explicitamente o acesso por código.");
    this.name = "StudentAccountSessionUnavailable";
  }
}

export type StudentOidcProvider = {
  id: "google" | "microsoft";
  name: string;
  path: string;
};

export type StudentOidcSession = {
  accountId: string;
  studentId: string | null;
  role: "STUDENT";
  /** Verified OIDC profile attributes, returned only for the authenticated session. */
  displayName?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  provider?: "google" | "microsoft";
};

export async function fetchStudentOidcProviders(): Promise<StudentOidcProvider[]> {
  const response = await apiFetch("/api/student-account/providers");
  if (response.status === 404) return []; // Off by default until configured.
  if (!response.ok) throw new Error("Não foi possível consultar os provedores de acesso.");
  const values: unknown = await response.json();
  if (!Array.isArray(values)) throw new Error("Resposta de provedores inválida.");
  return values.filter((item): item is StudentOidcProvider =>
    item != null && typeof item === "object" &&
    ("id" in item) && (item.id === "google" || item.id === "microsoft") &&
    ("name" in item) && typeof item.name === "string" &&
    ("path" in item) && typeof item.path === "string" &&
    item.path === `/api/student-oidc/authorization/${item.id}`
  );
}

export async function fetchStudentOidcSession(): Promise<StudentOidcSession | null> {
  // A stale server response must not silently reopen the account after logout.
  // The user must click a provider again; only that action clears this hint.
  if (studentAccountWasSignedOut()) throw new StudentAccountSessionUnavailable();
  const requestedAtEpoch = studentSessionEpoch;
  const response = await apiFetch("/api/student-account/session");
  // 404: OIDC is disabled. A browser that has already held an account
  // must never silently switch to another student's saved device credentials.
  if (response.status === 404) {
    if (accountWasObserved()) throw new StudentAccountSessionUnavailable();
    return null;
  }
  if (response.status === 401) {
    if (accountWasObserved()) throw new StudentAccountSessionUnavailable();
    return null; // never signed in here, so guest mode remains intentional
  }
  if (response.status === 403) throw new StudentAccountSessionUnavailable();
  if (!response.ok) throw new Error("Não foi possível consultar sua sessão.");
  const session = (await response.json()) as StudentOidcSession;
  if (requestedAtEpoch !== studentSessionEpoch) {
    throw new StudentAccountSessionUnavailable();
  }
  markAccountObserved();
  return session;
}


export type StudentAccessMethod = {
  provider: "google" | "microsoft" | "other";
  active: boolean;
  current: boolean;
  linkedAt: string;
};

/**
 * I02 read-only list of this account's own sign-in methods. The backend sends only the already-known owner account ID, not issuer, subject
 * or external identity identifiers; extra or malformed fields make the whole payload invalid (fail closed).
 * Returns null on 404 (older backend / OIDC off). 401/403 end the account view.
 */
export type StudentAccessMethodsSnapshot = { methods: StudentAccessMethod[]; canLink: boolean; canRemove: boolean };

export async function fetchStudentAccessMethods(owner: string): Promise<StudentAccessMethodsSnapshot | null> {
  const requestedAtEpoch = studentSessionEpoch;
  const response = await apiFetch("/api/student-account/access-methods");
  if (response.status === 404) return null;
  if (response.status === 401 || response.status === 403) throw new StudentAccountSessionUnavailable();
  if (!response.ok) throw new Error("Não foi possível consultar as formas de acesso.");
  const body: unknown = await response.json();
  if (requestedAtEpoch !== studentSessionEpoch) throw new StudentAccountSessionUnavailable();
  if (body == null || typeof body !== "object" || !Array.isArray((body as { methods?: unknown }).methods)) {
    throw new Error("Resposta de formas de acesso inválida.");
  }
  const envelope = body as { accountId?: unknown; methods: unknown[]; canLink?: unknown; canRemove?: unknown };
  if (envelope.accountId !== owner) throw new StudentAccountSessionUnavailable();
  const methods = envelope.methods;
  const parsed: StudentAccessMethod[] = [];
  for (const item of methods) {
    if (item == null || typeof item !== "object") throw new Error("Resposta de formas de acesso inválida.");
    const { provider, active, current, linkedAt } = item as Record<string, unknown>;
    if (Object.keys(item).some(key => !["provider", "active", "current", "linkedAt"].includes(key))
      || (provider !== "google" && provider !== "microsoft" && provider !== "other")
      || typeof active !== "boolean" || typeof current !== "boolean"
      || typeof linkedAt !== "string" || Number.isNaN(Date.parse(linkedAt))) {
      throw new Error("Resposta de formas de acesso inválida.");
    }
    parsed.push({ provider, active, current, linkedAt });
  }
  // The signed-in identity must be listed exactly once and active; anything else is not this account.
  if (parsed.filter((method) => method.current).length !== 1 || !parsed.some(method => method.current && method.active)) {
    throw new Error("Resposta de formas de acesso inválida.");
  }
  return { methods: parsed, canLink: envelope.canLink === true, canRemove: envelope.canLink === true && envelope.canRemove === true && parsed.some(method => method.active && !method.current) };
}

export type StudentIdentityOperation = "LINK" | "REMOVE";
export type StudentLinkStatus = {
  operation: StudentIdentityOperation;
  intentId: string;
  phase: "REAUTH" | "TARGET" | "CONFIRM";
  targetProvider: "google" | "microsoft" | null;
  targetName: string | null;
  expiresAt: string;
};

async function linkResponse(path: string, body?: object) {
  const response = await apiFetch(`/api/student-account/link/${path}`, body === undefined ? { cache: "no-store" } : {
    method: "POST", body: JSON.stringify(body), cache: "no-store",
  });
  if (response.status === 401 || response.status === 403) throw new StudentAccountSessionUnavailable();
  return response;
}

export async function fetchStudentLinkStatus(owner: string): Promise<StudentLinkStatus | null> {
  const epoch = studentSessionEpoch;
  const response = await linkResponse("status");
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Não foi possível verificar a vinculação.");
  const value: unknown = await response.json();
  if (epoch !== studentSessionEpoch) throw new StudentAccountSessionUnavailable();
  if (!value || typeof value !== "object") throw new Error("Resposta de vinculação inválida.");
  const { accountId, intentId, phase, targetProvider, targetName, expiresAt, operation } = value as Record<string, unknown>;
  if (accountId !== owner) throw new StudentAccountSessionUnavailable();
  if ((operation !== "LINK" && operation !== "REMOVE") || typeof intentId !== "string" || !/^[0-9a-f-]{36}$/i.test(intentId)
    || (phase !== "REAUTH" && phase !== "TARGET" && phase !== "CONFIRM")
    || (targetProvider !== null && targetProvider !== "google" && targetProvider !== "microsoft")
    || (targetName !== null && typeof targetName !== "string")
    || typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt))
    || (phase === "CONFIRM" && targetProvider === null)) throw new Error("Resposta de vinculação inválida.");
  return { intentId, phase, targetProvider, targetName, expiresAt, operation };
}

export async function startStudentIdentityLink(owner: string, provider: "google" | "microsoft", original: "google" | "microsoft", operation: StudentIdentityOperation = "LINK") {
  const epoch = studentSessionEpoch;
  const response = await linkResponse("start", { accountId: owner, provider, operation });
  if (!response.ok) throw new Error("Não foi possível iniciar a vinculação. Verifique sua conta.");
  const value: unknown = await response.json();
  if (epoch !== studentSessionEpoch) throw new StudentAccountSessionUnavailable();
  if (!value || typeof value !== "object" || !("authorizationUrl" in value) || typeof value.authorizationUrl !== "string") {
    throw new Error("Resposta de vinculação inválida.");
  }
  const url = new URL(value.authorizationUrl);
  // Never navigate to a destination from an untrusted response outside the configured providers.
  const trusted = original === "google" ? url.origin === "https://accounts.google.com" : url.origin === "https://login.microsoftonline.com";
  if (!trusted || url.username || url.password || url.hash) throw new Error("Endereço de autenticação inválido.");
  return url.href;
}

export async function finishStudentIdentityLink(action: "confirm" | "cancel", intentId: string) {
  const response = await linkResponse(action, { intentId });
  if (response.status !== 204) throw new Error("A vinculação não está mais disponível. Inicie novamente.");
}

export type StudentActiveClassroom = {
  enrollmentId: string;
  classroomId: string;
  classroomName: string;
  studentStudyAccessEnabled: boolean;
  /**
   * R-20: this account's OWN academic record in the classroom (teacher-side name), kept
   * apart from the provider profile name. Optional: older backends do not send it.
   */
  academicName?: string | null;
  preferredName?: string | null;
};

export type ClaimedEnrollment = {
  studentId: string;
  enrollmentId: string;
  classroomId: string;
  classroomName: string;
};

/** Returns null when the I2 rollout switch is OFF. */
export async function fetchStudentClassrooms(): Promise<StudentActiveClassroom[] | null> {
  const response = await apiFetch("/api/student-account/classrooms");
  if (response.status === 404) return null;
  if (response.status === 401 || response.status === 403) throw new StudentAccountSessionUnavailable();
  if (!response.ok) throw new Error("Não foi possível consultar as turmas desta conta.");
  return (await response.json()) as StudentActiveClassroom[];
}

export async function claimStudentEnrollment(token: string): Promise<ClaimedEnrollment> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Digite o código individual completo fornecido pelo professor.");
  }
  const response = await apiFetch("/api/student-account/enrollments/claim", {
    method: "POST",
    body: JSON.stringify({ token }), // Never put invitation secrets in a URL.
  });
  if (!response.ok) {
    throw new Error(response.status === 404
      ? "O vínculo por convite ainda não foi habilitado."
      : response.status === 401 || response.status === 403
        ? "Sua sessão expirou ou não possui permissão. Entre novamente."
        : response.status === 429
          ? "Muitas tentativas de vínculo. Aguarde antes de tentar novamente."
          : "Convite inválido, expirado, revogado ou já utilizado. Solicite um novo ao professor.");
  }
  return (await response.json()) as ClaimedEnrollment;
}

// ---- ADR-0074: classroom join link (token in URL fragment, POST body only) ----

const pendingJoinLinkKey = "ramuvi:pending-join-link";
const joinLinkToken = /^[A-Z2-7]{32}$/;

/** Accepts the token as copied/typed: lowercase, spaces or hyphens between groups. */
export function normalizeJoinLinkToken(raw: string): string | null {
  const compact = raw.replace(/[\s-]/g, "").toUpperCase();
  return joinLinkToken.test(compact) ? compact : null;
}

/**
 * Moves "#ingresso=TOKEN" out of the address bar into sessionStorage (tab-scoped,
 * cleared on logout) so it survives the OIDC redirect without staying in history.
 */
export function captureJoinLinkFromLocation(): string | null {
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const incoming = hash.get("ingresso");
    if (incoming !== null) {
      const token = normalizeJoinLinkToken(incoming);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      if (token) window.sessionStorage.setItem(pendingJoinLinkKey, token);
    }
    return window.sessionStorage.getItem(pendingJoinLinkKey);
  } catch {
    return null;
  }
}

/**
 * A link pasted inside the Learn shell follows the same path as one opened from a URL:
 * tab-scoped sessionStorage only (never localStorage), confirmed on /learn before anything changes.
 */
export function rememberPendingJoinLink(token: string): boolean {
  const normalized = normalizeJoinLinkToken(token);
  if (!normalized) return false;
  try {
    window.sessionStorage.setItem(pendingJoinLinkKey, normalized);
    return true;
  } catch {
    return false;
  }
}

/** Extracts the token from a pasted full link ("…#ingresso=TOKEN") or from the bare code. */
export function joinLinkTokenFromInput(raw: string): string | null {
  const marker = "#ingresso=";
  const candidate = raw.includes(marker) ? raw.slice(raw.indexOf(marker) + marker.length) : raw;
  return normalizeJoinLinkToken(candidate.split(/[&#?]/)[0] ?? "");
}

export function clearPendingJoinLink(): void {
  try { window.sessionStorage.removeItem(pendingJoinLinkKey); } catch { /* storage restricted */ }
}

export type ClassroomLinkPreview = {
  classroomName: string;
  expiresAt: string;
  requiresApproval: boolean;
  alreadyMember: boolean;
  pendingRequest: boolean;
  /**
   * R-16: this account already had a request on THIS link refused. Optional (older backends).
   * It is not a prediction of POSSIBLE_DUPLICATE, which the backend never discloses.
   */
  previouslyRejected?: boolean;
};
export type ClassroomJoinStatus =
  | "JOINED_NEW_STUDENT" | "LINKED_EXISTING_STUDENT" | "JOINED" | "ALREADY_MEMBER" | "PENDING_APPROVAL";
export type ClassroomJoinResult = { status: ClassroomJoinStatus; classroomName: string; journeysAvailable: boolean };
export type OwnJoinRequest = {
  requestId: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  classroomName: string;
  createdAt: string;
  decidedAt: string | null;
};

/**
 * Kind of failure, so the UI can offer a retry only when retrying makes sense.
 * "invalid" (R-17) covers unknown, expired and revoked links alike: the backend answers
 * the same way for all three, so the UI never reveals whether a link ever existed.
 */
export type ClassroomLinkErrorKind =
  | "invalid" | "session" | "disabled" | "throttled" | "network" | "server" | "refused";

export const INVALID_JOIN_LINK_MESSAGE =
  "Este link de ingresso não pode ser usado. Ele pode ter expirado, sido substituído pelo professor ou estar incompleto. Peça um novo link ao professor.";

export class ClassroomLinkError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly kind: ClassroomLinkErrorKind = "refused") {
    super(message);
    this.name = "ClassroomLinkError";
  }
}

async function linkFailure(response: Response): Promise<never> {
  let message = "";
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string") message = body.message;
  } catch { /* generic below */ }
  if (response.status === 401 || response.status === 403) {
    throw new ClassroomLinkError("Sua sessão expirou. Entre novamente com sua conta.", false, "session");
  }
  if (response.status === 404) {
    throw new ClassroomLinkError("O ingresso por link não está habilitado nesta instalação. Peça um convite individual ao professor.", false, "disabled");
  }
  if (response.status === 429) {
    throw new ClassroomLinkError("Muitas tentativas. Aguarde um minuto e tente novamente.", true, "throttled");
  }
  if (response.status >= 500) {
    throw new ClassroomLinkError("O servidor não respondeu como esperado. Tente novamente em instantes.", true, "server");
  }
  if (response.status === 400) {
    // Invalid, expired and revoked links share the exact backend message.
    // Other HTTP 400 errors (such as a constraint conflict) must not be
    // misrepresented as a bad invitation or cause the student to keep retrying.
    if (message.startsWith("Link de ingresso inválido, expirado ou revogado.")) {
      throw new ClassroomLinkError(INVALID_JOIN_LINK_MESSAGE, false, "invalid");
    }
    throw new ClassroomLinkError(
      "Não foi possível concluir o ingresso com estes dados. Fale com o professor antes de tentar novamente.",
      false, "refused",
    );
  }
  // 409: a decision about this account (refused request, deactivated enrollment...).
  throw new ClassroomLinkError(message || INVALID_JOIN_LINK_MESSAGE, false, message ? "refused" : "invalid");
}

async function linkPost(path: string, token: string): Promise<Response> {
  try {
    return await apiFetch(path, { method: "POST", body: JSON.stringify({ token }) });
  } catch {
    throw new ClassroomLinkError("Sem conexão com a Ramuvi. Verifique a internet e tente novamente.", true, "network");
  }
}

export async function previewClassroomLink(token: string): Promise<ClassroomLinkPreview> {
  const response = await linkPost("/api/student-account/classroom-links/preview", token);
  if (!response.ok) return linkFailure(response);
  return (await response.json()) as ClassroomLinkPreview;
}

export async function acceptClassroomLink(token: string): Promise<ClassroomJoinResult> {
  const response = await linkPost("/api/student-account/classroom-links/accept", token);
  if (!response.ok) return linkFailure(response);
  return (await response.json()) as ClassroomJoinResult;
}

/**
 * Strict variant used by the R-06 refresh: network/HTTP failures and malformed bodies
 * throw, so a failed refresh can never be read as "no longer pending".
 */
export async function loadOwnJoinRequests(): Promise<OwnJoinRequest[]> {
  const response = await apiFetch("/api/student-account/classroom-links/requests");
  if (!response.ok) throw new Error(`join requests: HTTP ${response.status}`);
  const items: unknown = await response.json();
  if (!Array.isArray(items)) throw new Error("join requests: unexpected body");
  return items as OwnJoinRequest[];
}

/** Informational only: any failure (feature OFF, offline) simply shows no requests. */
export async function fetchOwnJoinRequests(): Promise<OwnJoinRequest[]> {
  try {
    return await loadOwnJoinRequests();
  } catch {
    return [];
  }
}

/**
 * Honest copy: XP is recovered only when the teacher's record was proven (or approved).
 * There is no history-merge feature, so a new record must not promise one (R-13).
 */
export function joinResultMessage(result: ClassroomJoinResult): string {
  const journeys = result.journeysAvailable
    ? "As Jornadas publicadas desta turma aparecem no seu espaço de estudo."
    : "As Jornadas aparecerão quando o professor liberar o acesso a estudos desta turma.";
  switch (result.status) {
    case "LINKED_EXISTING_STUDENT":
      return `Você entrou na turma ${result.classroomName} com o cadastro que o professor já tinha, incluindo pontuações e progresso. ${journeys}`;
    case "JOINED_NEW_STUDENT":
      return `Você entrou na turma ${result.classroomName} com um cadastro novo, que começa sem histórico de participações anteriores. ${journeys}`;
    case "JOINED":
      return `Você entrou na turma ${result.classroomName}. ${journeys}`;
    case "ALREADY_MEMBER":
      return `Você já participa da turma ${result.classroomName}. ${journeys}`;
    case "PENDING_APPROVAL":
      return `Seu pedido para entrar na turma ${result.classroomName} foi enviado ao professor. Nenhum cadastro foi criado ou vinculado ainda; volte depois de ele aprovar.`;
  }
}

export async function logoutStudentOidc(): Promise<void> {
  const response = await apiFetch("/api/student-account/logout", { method: "POST" });
  if (!response.ok) throw new Error("Não foi possível sair desta conta.");
  studentSessionEpoch += 1;
  clearPendingJoinLink(); // Shared device: never leave a pending join link behind.
  // Preserve the verified identity boundary across reloads, while distinguishing a
  // deliberate sign-out from an unexpected session revocation in the UI.
  try { window.localStorage.setItem(signedOutAccountKey, "1"); }
  catch { /* localStorage may be unavailable; the backend already ended the session */ }
}
