import type { ActivityRunnerClient } from "./activity-runner-client";
import { apiRequest } from "./http/client";
import type { ParticipantActivity } from "./participant-submission-api";
import { fetchStudentOidcSession, StudentAccountSessionUnavailable } from "./student-oidc-api";
import { StudyApiError } from "./study-api";

/** Cookie + CSRF transport for one activity. No participant token, student id or enrollment id. */
export function accountActivityRunnerClient(activityId: string, pinnedAccount: string): ActivityRunnerClient {

  async function request<T>(id: string, path: string, init?: RequestInit): Promise<T> {
    // A session replaced in another tab must never feed this runner with another account's data.
    const session = await fetchStudentOidcSession();
    if (!session?.studentId || session.accountId !== pinnedAccount) {
      throw new StudentAccountSessionUnavailable();
    }
    const data = await apiRequest<T>(
      `/api/student-account/study/activities/${encodeURIComponent(id)}${path}`,
      { cache: "no-store", ...init, headers: { "X-Expected-Student-Account": pinnedAccount } },
      {
        errorMessage: "Não foi possível acessar a atividade.",
        errorFactory: (message, status) => new StudyApiError(message, status),
      },
    );
    const current = await fetchStudentOidcSession();
    if (!current || current.accountId !== pinnedAccount || current.studentId !== session.studentId) {
      throw new StudentAccountSessionUnavailable();
    }
    return data;
  }

  return {
    list: async () => [await request<ParticipantActivity>(activityId, "")],
    start: id => request<ParticipantActivity>(id, "/start", { method: "POST" }),
    saveItem: (id, submission, item, input) => request<ParticipantActivity>(
      id, `/submissions/${submission}/items/${item}`, { method: "PUT", body: JSON.stringify(input) }),
    submit: (id, submission) => request<ParticipantActivity>(id, `/submissions/${submission}/submit`, { method: "POST" }),
    recordPaste: (id, submission, itemId, characterCount) => request<void>(
      id, `/submissions/${submission}/evidence/paste`, { method: "POST", body: JSON.stringify({ itemId, characterCount }) }),
  };
}
