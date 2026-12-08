import { apiFetch } from "./auth-api";
import { fetchStudentOidcSession } from "./student-oidc-api";
import type {
  JourneyStudySummary,
  JourneyStudyView,
  JourneyContentDetailView,
} from "./study-api";

/**
 * Account access is never authorized by a local device claim. The server
 * resolves the OIDC issuer/subject and checks Student + active Enrollment for
 * every request. Tokens are not persisted in browser storage.
 */
const base = "/api/student-account/study/journeys";

export const ACCOUNT_JOURNEYS_UNAVAILABLE_MESSAGE =
  "As Jornadas pela conta ainda não estão disponíveis. Para usar um código de Jornada neste dispositivo, saia da conta.";

export class AccountJourneysUnavailable extends Error {
  constructor() {
    super(ACCOUNT_JOURNEYS_UNAVAILABLE_MESSAGE);
    this.name = "AccountJourneysUnavailable";
  }
}

export class VerifiedStudyCatalogError extends Error {
  constructor(message: string, public readonly status: number) { super(message); this.name = "VerifiedStudyCatalogError"; }
}

export type VerifiedStudyMode = "ACCOUNT" | "DEVICE";
export type VerifiedStudyAccess = {
  mode: VerifiedStudyMode;
  journeys?: JourneyStudySummary[];
};

async function verifiedRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    const detail = response.status === 401
      ? "Sua sessão expirou. Entre novamente na conta."
      : response.status === 403
        ? "Esta conta não está autorizada para o conteúdo."
        : response.status === 404
          ? "Jornada não encontrada ou não autorizada para esta matrícula."
          : `Falha ao carregar Jornada (${response.status}).`;
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export async function verifiedStudyAccess(): Promise<VerifiedStudyAccess> {
  const session = await fetchStudentOidcSession();
  if (!session) return { mode: "DEVICE" };
  const response = await apiFetch(base);
  if (response.status === 404) {
    // v0.12.7: account Journeys are switched off on the server. The browser may
    // hold device claims of OTHER students (shared device), so a signed-in
    // account never falls back to them silently — same rule as /learn/live.
    // Signing out is the explicit choice that re-enables code (DEVICE) access.
    throw new AccountJourneysUnavailable();
  }
  if (!response.ok) {
    throw new VerifiedStudyCatalogError(response.status === 401 || response.status === 403
      ? "Sua conta não pode acessar Jornadas. Entre novamente."
      : "Não foi possível consultar suas Jornadas. Tente novamente.", response.status);
  }
  return { mode: "ACCOUNT", journeys: (await response.json()) as JourneyStudySummary[] };
}

export function fetchVerifiedJourney(journeyId: string) {
  return verifiedRequest<JourneyStudyView>(`${base}/${encodeURIComponent(journeyId)}`);
}

export function fetchVerifiedContent(journeyId: string, contentId: string) {
  return verifiedRequest<JourneyContentDetailView>(
    `${base}/${encodeURIComponent(journeyId)}/contents/${encodeURIComponent(contentId)}`,
  );
}

export function startVerifiedContent(journeyId: string, contentId: string) {
  return verifiedRequest<JourneyStudyView>(
    `${base}/${encodeURIComponent(journeyId)}/contents/${encodeURIComponent(contentId)}/start`,
    { method: "POST", body: "{}" },
  );
}

export function completeVerifiedContent(journeyId: string, contentId: string) {
  return verifiedRequest<JourneyStudyView>(
    `${base}/${encodeURIComponent(journeyId)}/contents/${encodeURIComponent(contentId)}/complete`,
    { method: "POST", body: "{}" },
  );
}
