import { apiFetch } from "./auth-api";

export type StudentCapabilities = { liveMemberJoin: boolean; personalLibrary: boolean; submissionHistory: boolean; asyncActivityCatalog: boolean };

export const STUDENT_CAPABILITIES_OFF: StudentCapabilities = { liveMemberJoin: false, personalLibrary: false, submissionHistory: false, asyncActivityCatalog: false };

/**
 * v0.12.2 student switches. 401/403/404 (no OIDC session, OIDC off, older backend) and network
 * errors all mean OFF: the UI never announces a feature the backend does not expose.
 *
 * v0.12.7 (I7): StudyShell and MemberLiveClasses mount together on /learn and /learn/live and
 * both asked on every load. Callers now share the request that is still in flight; nothing is
 * kept once it settles, so a later sign-out or account switch always asks the server again.
 */
let inFlight: Promise<StudentCapabilities> | null = null;

export function fetchStudentCapabilities(): Promise<StudentCapabilities> {
  if (!inFlight) {
    inFlight = requestStudentCapabilities().finally(() => { inFlight = null; });
  }
  return inFlight;
}

async function requestStudentCapabilities(): Promise<StudentCapabilities> {
  try {
    const response = await apiFetch("/api/student-account/capabilities");
    if (!response.ok) return STUDENT_CAPABILITIES_OFF;
    const body = (await response.json()) as Partial<StudentCapabilities>;
    return { liveMemberJoin: body.liveMemberJoin === true, personalLibrary: body.personalLibrary === true, submissionHistory: body.submissionHistory === true, asyncActivityCatalog: body.asyncActivityCatalog === true };
  } catch {
    return STUDENT_CAPABILITIES_OFF;
  }
}
