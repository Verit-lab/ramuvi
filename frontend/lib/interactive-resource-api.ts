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

export type InteractiveBinding = { slot: string; resourceId: string; revision: number };
export type InteractiveComposition = { journeyId: string; stageId: string; updatedAt: string; mode: "STANDALONE" | "MARKDOWN"; documentSlots: string[]; bindings: InteractiveBinding[]; markdown: string | null; editable: boolean };
const stagePath = (journeyId: string, stageId: string) => "/api/journeys/" + encodeURIComponent(journeyId) + "/stages/" + encodeURIComponent(stageId) + "/interactive";
export const fetchInteractiveComposition = (journeyId: string, stageId: string) => apiRequest<InteractiveComposition>(stagePath(journeyId, stageId));
export const saveInteractiveComposition = (view: InteractiveComposition, bindings: InteractiveBinding[], markdown: string | null) =>
  apiRequest<InteractiveComposition>(stagePath(view.journeyId, view.stageId) + "/composition", { method: "PUT", body: JSON.stringify({ expectedUpdatedAt: view.updatedAt, bindings, markdown }) });
export const readInteractiveRevision = (id: string, revision: number) => apiRequest<InteractiveRevision>(BASE + "/" + encodeURIComponent(id) + "/revisions/" + revision);

export type MaterialInteractiveComposition = Omit<InteractiveComposition,"journeyId"|"stageId"> & { materialId: string; revision: number };
const materialPath = (id: string) => "/api/library/resources/" + encodeURIComponent(id) + "/interactive";
export const fetchMaterialInteractiveComposition = (id: string) => apiRequest<MaterialInteractiveComposition>(materialPath(id));
export const saveMaterialInteractiveComposition = (view: MaterialInteractiveComposition, bindings: InteractiveBinding[], markdown: string) =>
  apiRequest<MaterialInteractiveComposition>(materialPath(view.materialId), { method: "PUT", body: JSON.stringify({ expectedRevision: view.revision, bindings, markdown }) });
