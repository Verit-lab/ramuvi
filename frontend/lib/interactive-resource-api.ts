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

export type InteractiveUsage = { journeyId: string; journeyTitle: string; stageId: string; stageTitle: string; slot: string; revision: number; updatedAt: string; status: string };
export type InteractiveUsagePage = { latestRevision: number; archived: boolean; usages: InteractiveUsage[]; hasMore: boolean };
export const fetchInteractiveUsage = (id: string, offset = 0) =>
  apiRequest<InteractiveUsagePage>(BASE + "/" + encodeURIComponent(id) + "/usage?offset=" + offset);
export const upgradeInteractiveBindings = (id: string, targetRevision: number, rows: InteractiveUsage[]) =>
  apiRequest<{ updated: number }>(BASE + "/" + encodeURIComponent(id) + "/upgrade-bindings", {
    method: "POST", body: JSON.stringify({ targetRevision, targets: rows.map(row => ({
      journeyId: row.journeyId, stageId: row.stageId, slot: row.slot,
      expectedRevision: row.revision, expectedUpdatedAt: row.updatedAt,
    })) }),
  });
