import { apiRequest } from "./http/client";
export type KeyChange = { answer: string | boolean; annulled: boolean; expectedRevision: number };
export type Impact = { fingerprint: string; affected: number; increased: number; decreased: number; published: number; preserved: number };
export type KeyHistory = { id: string; questionId: string; revision: number; previousAnswer: string | boolean | null; answer: string | boolean; previousAnnulled: boolean; annulled: boolean; reason: string; actor: string; createdAt: string; affected: number; preserved: number };
export type QuestionStats = { questionId: string; position: number; statement: string; correct: number; incorrect: number; unanswered: number; manualReview: number; annulled: number };
const root = (id: string) => "/api/activities/" + encodeURIComponent(id) + "/objective-keys";
export function previewKey(id: string, question: string, change: KeyChange) {
  return apiRequest<Impact>(root(id) + "/" + encodeURIComponent(question) + "/preview", { method: "POST", body: JSON.stringify(change) });
}
export function applyKey(id: string, question: string, change: KeyChange, fingerprint: string, reason: string) {
  return apiRequest<{revisionId: string; revision: number; impact: Impact}>(root(id) + "/" + encodeURIComponent(question) + "/apply", { method: "POST", body: JSON.stringify({...change, fingerprint, reason}) });
}
export function keyHistory(id: string) { return apiRequest<KeyHistory[]>(root(id) + "/history"); }
export function questionStatistics(id: string) { return apiRequest<QuestionStats[]>(root(id) + "/statistics"); }

export type ScoreChange = { submissionId: string; studentName: string; attempt: number; previousPoints: number; newPoints: number; wasPublished: boolean };
export function scoreHistory(id: string, revisionId: string) { return apiRequest<ScoreChange[]>(root(id) + "/history/" + encodeURIComponent(revisionId) + "/scores"); }
