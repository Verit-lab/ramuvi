import { apiRequest } from "./http/client";
import { fetchStudentOidcSession, StudentAccountSessionUnavailable } from "./student-oidc-api";
import { StudyApiError } from "./study-api";
import type { ParticipantActivity } from "./participant-submission-api";

export type HistoryItem = Pick<ParticipantActivity, "id" | "title" | "publishedFeedback" | "feedbackPublishedAt" | "publishedScore"> & {
  classroomName: string;
  submissionStatus: Exclude<ParticipantActivity["submissionStatus"], "NOT_STARTED" | "IN_PROGRESS">;
  attemptNumber: number;
  submittedAt: string;
};
export type SubmissionHistoryPage = { items: HistoryItem[]; page: number; hasNext: boolean };

export async function fetchSubmissionHistory(page: number, signal?: AbortSignal): Promise<SubmissionHistoryPage> {
  const session = await fetchStudentOidcSession();
  if (!session) throw new StudentAccountSessionUnavailable();
  if (!session.studentId) throw new StudyApiError("Vincule sua conta a uma turma para consultar suas entregas.",403);
  return apiRequest<SubmissionHistoryPage>(`/api/student-account/study/submissions?page=${page}`,
    { cache: "no-store", signal }, {
      errorMessage: "Não foi possível consultar suas entregas.",
      errorFactory: (message, status) => new StudyApiError(message, status),
    });
}
