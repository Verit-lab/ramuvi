import type { ClassroomJoinResult, StudentActiveClassroom, StudentOidcSession } from "./student-oidc-api";
import { StudyApiError, type JourneyStudySummary } from "./study-api";
import { StudentAccountSessionUnavailable } from "./student-oidc-api";
import { AccountJourneysUnavailable, VerifiedStudyCatalogError } from "./verified-study-api";
import { contentStudyExcerpt } from "./study-excerpt";

/**
 * Why the authenticated /learn dashboard has no Journeys to show (R-03).
 * Derived only from what the account API reports; it never claims that a
 * Journey was or was not published, because that is not exposed to students.
 */
export type LearnEmptyState =
  | { kind: "loading" }
  /** Classroom lookup failed: do not pretend the student simply has no Journeys. */
  | { kind: "unknown-error" }
  /** Classroom listing is unavailable (rollout switch OFF or DEVICE mode). */
  | { kind: "unknown" }
  | { kind: "no-classrooms" }
  /** At least one classroom still has study access turned off by the teacher. */
  | { kind: "study-blocked"; blockedClassroomNames: string[]; hasEnabledClassrooms: boolean }
  | { kind: "no-available-journeys" };

export function learnEmptyState(
  classrooms: StudentActiveClassroom[] | null | undefined,
  failed = false,
): LearnEmptyState {
  if (failed) return { kind: "unknown-error" };
  if (classrooms === undefined) return { kind: "loading" };
  if (classrooms === null) return { kind: "unknown" };
  if (classrooms.length === 0) return { kind: "no-classrooms" };
  const blocked = classrooms.filter((classroom) => !classroom.studentStudyAccessEnabled);
  if (blocked.length > 0) {
    return {
      kind: "study-blocked",
      blockedClassroomNames: [...new Set(blocked.map((classroom) => classroom.classroomName))],
      hasEnabledClassrooms: blocked.length < classrooms.length,
    };
  }
  return { kind: "no-available-journeys" };
}

/** Accessible attributes for a 0–100 progress bar (R-24). */
export function progressBarAttributes(percent: number, label: string) {
  const value = Number.isFinite(percent) ? Math.min(100, Math.max(0, Math.round(percent))) : 0;
  return {
    role: "progressbar" as const,
    "aria-label": label,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": value,
    "aria-valuetext": `${value}% concluído`,
  };
}

export type JourneyStudyStatus = "NEW" | "ACTIVE" | "DONE";

/**
 * Single classification for Home and catalog: a Journey the API reports as
 * started is ACTIVE even at 0% (e.g. opened but nothing completed yet).
 */
export function journeyStudyStatus(summary: Pick<JourneyStudySummary, "started" | "progress">): JourneyStudyStatus {
  const percent = summary.progress?.percent ?? 0;
  if (percent >= 100) return "DONE";
  if (summary.started || percent > 0) return "ACTIVE";
  return "NEW";
}

const STUDY_READY_JOIN_STATUSES: ReadonlySet<ClassroomJoinResult["status"]> = new Set([
  "JOINED", "JOINED_NEW_STUDENT", "LINKED_EXISTING_STUDENT", "ALREADY_MEMBER",
]);

/**
 * R-11: after a confirmed join, open the study dashboard directly only when the
 * membership is effective and the refreshed account session is linked to a student.
 * PENDING_APPROVAL, failures (no result) and unlinked identities stay on the account card.
 */
export function shouldOpenStudyAfterJoin(
  result: ClassroomJoinResult | null | undefined,
  session: StudentOidcSession | null | undefined,
): boolean {
  return Boolean(result && STUDY_READY_JOIN_STATUSES.has(result.status) && session?.studentId);
}

/** One recovery contract for Home and catalog; never switch identity on failure. */
export function studyCatalogRecovery(caught: unknown): { message: string; accountRequired: boolean } {
  const accountRequired = caught instanceof StudentAccountSessionUnavailable
    || caught instanceof AccountJourneysUnavailable
    || ((caught instanceof StudyApiError || caught instanceof VerifiedStudyCatalogError) && [401, 403].includes(caught.status));
  return { accountRequired, message: accountRequired && caught instanceof Error
    ? caught.message : "Confira sua conexão e tente novamente." };
}

export const JOURNEY_STATUS_LABELS: Record<JourneyStudyStatus, string> = {
  NEW: "Não iniciada", ACTIVE: "Em andamento", DONE: "Concluída",
};

/** Suppress importer metadata and clean display text without mutating the source. */
export function journeyDescription(journey: Pick<JourneyStudySummary, "title" | "description">) {
  const description = journey.description?.trim() ?? "";
  if ([
    "estrutura preservada a partir do markdown fornecido.",
    "estrutura preservada a partir do texto fornecido.",
    "estrutura preservada a partir do notion fornecido.",
  ].includes(description.toLowerCase())) return "";
  return contentStudyExcerpt(description, journey.title);
}

export function journeyCardDescription(journey: JourneyStudySummary) {
  const state = journeyStudyStatus(journey);
  if (state === "DONE") return "";
  if (journey.currentContentId && journey.currentContentTitle) {
    return (state === "ACTIVE" ? "Continuar: " : "Começar: ") + journey.currentContentTitle;
  }
  return journeyDescription(journey) || "Percurso de estudo";
}
