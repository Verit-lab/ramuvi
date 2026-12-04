import { apiRequest } from "./http/client";
import { fetchStudentOidcSession, StudentAccountSessionUnavailable } from "./student-oidc-api";
import { StudyApiError } from "./study-api";
import type { ParticipantActivity } from "./participant-submission-api";

export type CatalogActivity = {
  id: string; title: string; topic: string | null; classroomName: string;
  timeLimitMinutes: number | null; closesAt: string | null; deadlineAt: string | null;
  submissionStatus: ParticipantActivity["submissionStatus"];
};
export type ActivityCatalogPage = { items: CatalogActivity[]; page: number; hasNext: boolean; serverNow: string };

export async function fetchStudentActivityCatalog(page: number, signal?: AbortSignal): Promise<ActivityCatalogPage & { accountId: string }> {
  const session = await fetchStudentOidcSession();
  if (signal?.aborted) throw new DOMException("Consulta cancelada.", "AbortError");
  if (!session) throw new StudentAccountSessionUnavailable();
  if (!session.studentId) throw new StudyApiError("Vincule sua conta a uma turma.",403);
  const data = await apiRequest<ActivityCatalogPage>(`/api/student-account/study/activities?page=${page}`,
    { cache:"no-store", signal }, {
      errorMessage: "Não foi possível consultar suas atividades.",
      errorFactory: (message,status) => new StudyApiError(message,status),
    });
  if (signal?.aborted) throw new DOMException("Consulta cancelada.", "AbortError");
  const current = await fetchStudentOidcSession();
  if (signal?.aborted) throw new DOMException("Consulta cancelada.", "AbortError");
  if (!current || current.accountId !== session.accountId || current.studentId !== session.studentId)
    throw new StudentAccountSessionUnavailable();
  return { ...data, accountId: session.accountId };
}
