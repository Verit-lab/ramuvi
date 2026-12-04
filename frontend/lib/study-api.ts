import { apiRequest } from "./http/client";
import { HttpApiError } from "./http/errors";
import { fetchStudentOidcSession } from "./student-oidc-api";
import { verifiedStudyAccess, type VerifiedStudyMode } from "./verified-study-api";

export type StudyState = "COMPLETED" | "CURRENT" | "AVAILABLE" | "LOCKED";
export type JourneyProgressSummary = { completedContents: number; totalContents: number; percent: number };
export type JourneyStudySummary = {
  id: string;
  title: string;
  description: string | null;
  progress: JourneyProgressSummary;
  currentContentId: string | null;
  currentContentTitle: string | null;
  started: boolean;
  lastStudiedAt: string | null;
  classroomId?: string;
  classroomName?: string;
  classroomCode?: string | null;
  offlineAllowed?: boolean;
};
export type JourneyContentView = {
  id: string;
  title: string;
  description: string | null;
  state: StudyState;
  resourceId: string | null;
  hasExternalSource: boolean;
};
export type JourneyModuleView = { id: string | null; title: string; description: string | null; contents: JourneyContentView[] };
export type AchievementCode = "FIRST_CONTENT_COMPLETED" | "FIRST_MODULE_COMPLETED" | "FIRST_JOURNEY_COMPLETED";
export type AchievementView = { code: AchievementCode; title: string; description: string; unlocked: boolean; unlockedAt: string | null };
export type AchievementSummary = { unlocked: number; total: number; items: AchievementView[] };

export type JourneyStudyView = {
  id: string;
  title: string;
  description: string | null;
  progress: JourneyProgressSummary;
  modules: JourneyModuleView[];
  newlyUnlockedAchievements: AchievementView[];
  releasedChapterCount: number | null;
};
export type JourneyContentDetailView = JourneyContentView & {
  body: string | null;
  format: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  /** The Journey or the linked material forbids copying in the reader. */
  copyProtected: boolean;
  interactive?: { slot: string; revision: number; documentJson: string }[];
  /** ADR-0090: absent on older servers. UNAVAILABLE is explicit, never an empty success. */
  interactiveStatus?: "NONE" | "AVAILABLE" | "UNAVAILABLE";
  interactiveNotice?: string | null;
  /** Absent on older servers; manual remains the backwards-compatible default. */
  completionRule?: "MANUAL" | "ACTIVITY_SUBMITTED" | "ACTIVITY_GRADED";
};

export function requiresActivityCompletion(content: Pick<JourneyContentDetailView, "completionRule">): boolean {
  return content.completionRule === "ACTIVITY_SUBMITTED" || content.completionRule === "ACTIVITY_GRADED";
}

export function isInteractiveUnavailable(content: Pick<JourneyContentDetailView, "interactiveStatus">): boolean {
  return content.interactiveStatus === "UNAVAILABLE";
}

/** Opening a CURRENT stage records "started", except when the server would refuse it. */
export function shouldStartStudy(content: Pick<JourneyContentDetailView, "state" | "interactiveStatus">): boolean {
  return content.state === "CURRENT" && !isInteractiveUnavailable(content);
}

export class StudyApiError extends HttpApiError {
  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message, status, fields);
    this.name = "StudyApiError";
  }
}

function studyRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  return apiRequest<T>(
    path,
    {
      ...init,
      headers: {
        "X-Study-Token": token,
        ...init?.headers,
      },
    },
    {
      credentials: "omit",
      errorMessage: (status) => `Falha ao carregar estudos (${status}).`,
      errorFactory: (message, status) => new StudyApiError(message, status),
    },
  );
}

export type LiveSessionSummary = {
  sessionId: string;
  classroomId: string;
  classroomName: string;
  sessionTitle: string;
  joinCode: string;
  startedAt: string;
};

export function fetchStudyAchievements(token: string) {
  return studyRequest<AchievementSummary>("/api/learn/achievements", token);
}
export async function fetchAllStudyAchievements(): Promise<AchievementSummary> {
  const account = await fetchStudentOidcSession();
  if (account) {
    if (!account.studentId) throw new StudyApiError("Vincule sua conta a uma turma para consultar suas conquistas.", 403);
    return apiRequest<AchievementSummary>("/api/student-account/study/achievements", { cache: "no-store" }, {
      errorMessage: status => status === 404
        ? "As conquistas pela conta ainda não estão disponíveis."
        : status === 401 || status === 403 ? "Verifique sua conta para consultar as conquistas."
          : "Não foi possível carregar suas conquistas.",
      errorFactory: (message, status) => new StudyApiError(message, status),
    });
  }
  // A verified identity never falls back to claims saved by another student.
  const claims = studyDeviceClaims();
  if (!claims.length) throw new StudyApiError("Entre com sua conta ou vincule seu acesso de estudo.", 401);
  // Legacy API returns all milestones for the student behind one credential.
  // Never merge milestones from different local credentials.
  let denied = true;
  for (const claim of claims) {
    try { return await fetchStudyAchievements(claim.token); }
    catch (error) {
      if (!(error instanceof StudyApiError) || ![401, 403].includes(error.status)) denied = false;
    }
  }
  throw new StudyApiError(denied ? "O acesso de estudo salvo não está mais autorizado." : "Não foi possível carregar suas conquistas.", denied ? 401 : 503);
}

export function fetchStudyLiveSessions(token: string) {
  return studyRequest<LiveSessionSummary[]>("/api/learn/live", token);
}
export type JourneyRedemptionResult = { journeyId: string; title: string; description: string | null; alreadyAdded: boolean };
export type JourneyRedemptionPreview = { journeyId: string; title: string; classroomId: string; classroomName: string };
export function previewJourneyCode(code: string) {
  return apiRequest<JourneyRedemptionPreview>(`/api/learn/journeys/redeem/${encodeURIComponent(code.trim().toUpperCase())}`, undefined, {
    credentials: "omit",
    errorMessage: (status) => `Não foi possível validar o código da Jornada (${status}).`,
    errorFactory: (message, status) => new StudyApiError(message, status),
  });
}

export async function redeemJourneyCode(code: string): Promise<JourneyRedemptionResult> {
  const claims = studyDeviceClaims();
  if (!claims.length) throw new StudyApiError("Entre com sua conta em /learn para estudar as Jornadas da turma.", 401);
  let lastError: unknown;
  for (const claim of claims) {
    try {
      return await studyRequest<JourneyRedemptionResult>("/api/learn/journeys/redeem", claim.token, {
        method: "POST", body: JSON.stringify({ code: code.trim().toUpperCase() }),
      });
    } catch (error) { lastError = error; }
  }
  throw lastError instanceof Error ? lastError : new StudyApiError("Não foi possível adicionar a Jornada.", 400);
}

export function fetchStudyJourneys(token: string) { return studyRequest<JourneyStudySummary[]>("/api/learn/journeys", token); }
export function fetchStudyJourney(id: string, token: string) { return studyRequest<JourneyStudyView>(`/api/learn/journeys/${encodeURIComponent(id)}`, token); }
export function fetchStudyContent(journeyId: string, contentId: string, token: string) {
  return studyRequest<JourneyContentDetailView>(`/api/learn/journeys/${encodeURIComponent(journeyId)}/contents/${encodeURIComponent(contentId)}`, token);
}
export function startStudyContent(journeyId: string, contentId: string, token: string) {
  return studyRequest<JourneyStudyView>(`/api/learn/journeys/${encodeURIComponent(journeyId)}/contents/${encodeURIComponent(contentId)}/start`, token, { method: "POST", body: "{}" });
}
export function completeStudyContent(journeyId: string, contentId: string, token: string) {
  return studyRequest<JourneyStudyView>(`/api/learn/journeys/${encodeURIComponent(journeyId)}/contents/${encodeURIComponent(contentId)}/complete`, token, { method: "POST", body: "{}" });
}

export function studyDeviceClaims(): Array<{ classroomId: string; token: string }> {
  if (typeof window === "undefined") return [];
  const prefix = "arena-dev-device:";
  const result: Array<{ classroomId: string; token: string }> = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const token = window.localStorage.getItem(key);
    if (token) result.push({ classroomId: key.slice(prefix.length), token });
  }
  return result;
}

export async function fetchAllStudyLiveSessions(): Promise<LiveSessionSummary[]> {
  const claims = studyDeviceClaims();
  if (!claims.length) return []; // No remembered code-based classrooms to consult.
  const results = await Promise.allSettled(claims.map((claim) => fetchStudyLiveSessions(claim.token)));
  // A total outage must not look like "no live classes". When at least one
  // classroom answers, keep its sessions even if other saved claims are stale.
  if (results.every((result) => result.status === "rejected")) {
    throw new StudyApiError("Não foi possível consultar as sessões da Arena. Verifique a conexão e tente novamente.", 503);
  }
  const unique = new Map<string, LiveSessionSummary>();
  results.forEach((result) => {
    if (result.status === "fulfilled") {
      result.value.forEach((session) => unique.set(session.sessionId, session));
    }
  });
  return [...unique.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export type MultiClassroomJourneySummary = JourneyStudySummary & { studyToken: string; classroomId: string };
export async function fetchStudyJourneyCatalog(): Promise<{
  mode: VerifiedStudyMode;
  journeys: MultiClassroomJourneySummary[];
}> {
  const verified = await verifiedStudyAccess();
  if (verified.mode === "ACCOUNT") {
    return {
      mode: "ACCOUNT",
      journeys: (verified.journeys ?? []).map((journey) => ({
        ...journey,
        // An account never receives a device access token.
        studyToken: "",
        classroomId: journey.classroomId ?? "",
      })),
    };
  }
  return { mode: "DEVICE", journeys: await fetchDeviceStudyJourneys() };
}

export async function fetchAllStudyJourneys(): Promise<MultiClassroomJourneySummary[]> {
  return (await fetchStudyJourneyCatalog()).journeys;
}

async function fetchDeviceStudyJourneys(): Promise<MultiClassroomJourneySummary[]> {
  const claims = studyDeviceClaims();
  const results = await Promise.allSettled(claims.map(async (claim) => {
    const journeys = await fetchStudyJourneys(claim.token);
    return journeys.map((journey) => ({ ...journey, studyToken: claim.token, classroomId: journey.classroomId ?? claim.classroomId }));
  }));
  if (results.length && results.every(result => result.status === "rejected")) {
    const allDenied = results.every(result => result.status === "rejected" && result.reason instanceof StudyApiError && [401,403].includes(result.reason.status));
    throw new StudyApiError(allDenied ? "O acesso de estudo salvo não está mais autorizado." : "Não foi possível consultar as Jornadas deste dispositivo.", allDenied ? 401 : 503);
  }
  const groups = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  const unique = new Map<string, MultiClassroomJourneySummary>();
  groups.flat().forEach((journey) => unique.set(`${journey.classroomId}:${journey.id}`, journey));
  return [...unique.values()].sort((a,b) => (b.lastStudiedAt ?? "").localeCompare(a.lastStudiedAt ?? ""));
}

function teacherPreviewRequest<T>(path: string): Promise<T> {
  return apiRequest<T>(path, undefined, {
    errorMessage: (status) => `Falha ao abrir prévia da jornada (${status}).`,
    errorFactory: (message, status) => new StudyApiError(message, status),
  });
}

export function fetchTeacherStudyPreview(journeyId: string) {
  return teacherPreviewRequest<JourneyStudyView>(`/api/journeys/${encodeURIComponent(journeyId)}/study-preview`);
}
export function fetchTeacherContentPreview(journeyId: string, contentId: string) {
  return teacherPreviewRequest<JourneyContentDetailView>(`/api/journeys/${encodeURIComponent(journeyId)}/study-preview/contents/${encodeURIComponent(contentId)}`);
}

export type StudentProfile = {
  studentId: string;
  name: string;
  namePending: boolean;
  registration: string | null;
  email: string | null;
  emailSetByTeacher: boolean;
  classroomName: string;
  preferredName: string | null;
  complete: boolean;
};
export type StudentProfileEntry = StudentProfile & { studyToken: string; classroomId: string };

export function fetchStudentProfile(token: string) {
  return studyRequest<StudentProfile>("/api/learn/profile", token);
}
export function updateStudentProfile(token: string, input: { name?: string; email?: string }) {
  return studyRequest<StudentProfile>("/api/learn/profile", token, {
    method: "PUT",
    body: JSON.stringify({ name: input.name?.trim() || null, email: input.email?.trim() || null }),
  });
}
/** One entry per student remembered on this device (a shared tablet may hold more than one). */
export async function fetchAllStudentProfiles(): Promise<StudentProfileEntry[]> {
  const loaded = await Promise.all(studyDeviceClaims().map(async (claim) => {
    try { return { ...(await fetchStudentProfile(claim.token)), studyToken: claim.token, classroomId: claim.classroomId }; } catch { return null; }
  }));
  const unique = new Map<string, StudentProfileEntry>();
  loaded.forEach((profile) => { if (profile && !unique.has(profile.classroomId + ":" + profile.studentId)) unique.set(profile.classroomId + ":" + profile.studentId, profile); });
  return [...unique.values()];
}
