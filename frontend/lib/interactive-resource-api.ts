import { apiRequest } from "./http/client";

const BASE = "/api/library/interactive";
export type InteractiveSummary = { id: string; revision: number; title: string; archived: boolean; createdAt: string };
export type InteractiveRevision = { resourceId: string; revision: number; contractVersion: number; documentJson: string; sha256: string; sizeBytes: number; createdAt: string; archived: boolean };

export const listInteractiveResources = (archived: boolean) => apiRequest<InteractiveSummary[]>(BASE + "?archived=" + archived);
export const readInteractiveResource = (id: string) => apiRequest<InteractiveRevision>(BASE + "/" + encodeURIComponent(id));
export const createInteractiveResource = (raw: string) => apiRequest<InteractiveRevision>(BASE, { method: "POST", body: raw });
export const reviseInteractiveResource = (id: string, expectedRevision: number, raw: string) =>
  apiRequest<InteractiveRevision>(BASE + "/" + encodeURIComponent(id) + "?expectedRevision=" + expectedRevision, { method: "PUT", body: raw });
export const archiveInteractiveResource = (id: string, archived: boolean) =>
  apiRequest<void>(BASE + "/" + encodeURIComponent(id) + (archived ? "/archive" : "/restore"), { method: "POST" });
