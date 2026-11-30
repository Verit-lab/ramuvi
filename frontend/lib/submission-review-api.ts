
import { apiRequest } from "./http/client";
import type { SubmissionDashboardStatus } from "./submission-dashboard-api";

export type SubmissionReviewItem = {
  id: string;
  kind: "QUESTION_RESPONSE" | "TEXT" | "LINK" | "CODE" | "FILE" | "ARTIFACT";
  questionId: string | null;
  position: number;
  content: unknown;
};

export type SubmissionReviewQuestion = {
  id: string;
  type: string;
  statement: string;
  expectedAnswer: unknown;
  explanation: string | null;
  evaluationCriteriaJson: string | null;
  code: string | null;
  language: string | null;
};

export type SubmissionReview = {
  submissionId: string;
  activityId: string;
  activityTitle: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  displayName: string;
  status: SubmissionDashboardStatus;
  attemptNumber: number;
  submittedAt: string | null;
  items: SubmissionReviewItem[];
  questions: SubmissionReviewQuestion[];
  assessmentId: string;
  teacherNotes: string | null;
  assessmentUpdatedAt: string;
  individualOptionOrder?: boolean;
  individualQuestionOrder?: boolean;
  objectiveGrading?: {
    questions: { questionId: string; status: "CORRECT" | "INCORRECT" | "UNANSWERED" | "MANUAL_REVIEW" | "ANNULLED"; awardedPoints: number | null; maxPoints: number }[];
    awardedPoints: number;
    maxPoints: number;
    pendingQuestions: number;
    complementary: boolean;
  };
};

function submissionReviewRequest(path: string, init?: RequestInit): Promise<SubmissionReview> {
  return apiRequest<SubmissionReview>(path, init, {
    errorMessage: (status) => `Falha ao carregar correção (${status}).`,
  });
}

export function openSubmissionReview(activityId: string, submissionId: string) {
  return submissionReviewRequest(`/api/activities/${activityId}/submissions/${submissionId}/review/open`, { method: "POST", body: "{}" });
}

export function saveSubmissionReviewNotes(activityId: string, submissionId: string, teacherNotes: string) {
  return submissionReviewRequest(`/api/activities/${activityId}/submissions/${submissionId}/review/notes`, {
    method: "PUT",
    body: JSON.stringify({ teacherNotes }),
  });
}
