import { apiRequest } from "./http/client";
import type { LibraryFormat, SnapshotInteractive } from "./student-library-api";

export type LessonMaterialCard = {
  id: string;
  title: string;
  revision: number;
  format: LibraryFormat;
};
export type LessonMaterialGrant = LessonMaterialCard & { resourceId: string; snapshotId: string };
export type LessonMaterialContent = SnapshotInteractive & {
  title: string;
  summary: string | null;
  format: LibraryFormat;
  body: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  revision: number;
  copyProtected: boolean;
  externalReference: boolean;
};

const teacherPath = (sessionId: string) => `/api/sessions/${encodeURIComponent(sessionId)}/lesson-materials`;
const participantPath = (code: string) => `/api/join/${encodeURIComponent(code)}/lesson-materials`;

export function listLessonMaterialGrants(sessionId: string) {
  return apiRequest<LessonMaterialGrant[]>(teacherPath(sessionId), { cache: "no-store" });
}
export function grantLessonMaterial(sessionId: string, resourceId: string) {
  return apiRequest<LessonMaterialGrant>(teacherPath(sessionId), {
    method: "POST", body: JSON.stringify({ resourceId }),
  });
}
export function revokeLessonMaterial(sessionId: string, id: string) {
  return apiRequest<void>(`${teacherPath(sessionId)}/${encodeURIComponent(id)}`, { method: "DELETE" });
}
export function listParticipantLessonMaterials(code: string, token: string, signal?: AbortSignal) {
  return apiRequest<LessonMaterialCard[]>(participantPath(code),
    { cache: "no-store", headers: { "X-Participant-Token": token }, signal }, { credentials: "omit" });
}
export function readParticipantLessonMaterial(code: string, token: string, id: string, signal?: AbortSignal) {
  return apiRequest<LessonMaterialContent>(`${participantPath(code)}/${encodeURIComponent(id)}`,
    { cache: "no-store", headers: { "X-Participant-Token": token }, signal }, { credentials: "omit" });
}
