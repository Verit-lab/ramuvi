import { apiRequest } from "./http/client";
import type { Journey } from "./journey-api";

export type ContentIngestionSource =
  | "AI"
  | "TEMPLATE"
  | "TEXT"
  | "MARKDOWN"
  | "FILE"
  | "URL"
  | "NOTION"
  | "LIBRARY";

/** v0.13.1: how a Library material becomes a Journey. */
export type LibraryOrganization = "WHOLE" | "STRUCTURED";
export type ImportOrganization = "WHOLE" | "AUTO" | "CUSTOM" | "AI_ASSISTED";

/** Library material and revision a draft was prepared from (resolved again by the backend). */
export type LibraryOrigin = { resourceId: string; revision: number; title: string };

export type DraftItemType =
  | "CONTENT"
  | "ACTIVITY"
  | "QUIZ"
  | "CHALLENGE"
  | "CHECKPOINT"
  | "EXTERNAL_RESOURCE";

export type ContentIngestionCapabilities = {
  aiConfigured: boolean;
  templates: string[];
  directTextSources: string[];
  supportedFileExtensions: string[];
  externalUrlSupported: boolean;
  notionLinkSupported: boolean;
};

export type ContentDraftItem = {
  title: string;
  description: string | null;
  type: DraftItemType;
  body: string | null;
  sourceUrl: string | null;
  /** Set when the item is the Library material itself: its content comes from the backend snapshot. */
  libraryResourceId?: string | null;
};

export type ContentDraftSection = {
  title: string;
  description: string | null;
  items: ContentDraftItem[];
};

export type ContentDraft = {
  title: string;
  description: string;
  source: ContentIngestionSource;
  sourceLabel: string | null;
  sections: ContentDraftSection[];
  structureAnalysis?: {
    mode: "DETERMINISTIC" | "AI_ASSISTED";
    confidence: number;
    aiUsed: boolean;
    message: string;
  } | null;
  origin?: LibraryOrigin | null;
  originalContent?: string | null;
};

export type ContentPreviewRequest = {
  classroomId: string;
  source: ContentIngestionSource;
  title?: string;
  description?: string;
  templateKey?: string;
  content?: string;
  sourceUrl?: string;
  sourceLabel?: string;
  libraryResourceId?: string;
  organization?: LibraryOrganization;
  importOrganization?: ImportOrganization;
};

function contentIngestionRequest<T>(path: string, init?: RequestInit): Promise<T> {
  return apiRequest<T>(path, init, {
    errorMessage: (status) => `Falha na preparação da jornada (${status}).`,
  });
}

export function fetchContentIngestionCapabilities() {
  return contentIngestionRequest<ContentIngestionCapabilities>("/api/content-ingestion/capabilities");
}

export function previewContentIngestion(input: ContentPreviewRequest) {
  return contentIngestionRequest<ContentDraft>("/api/content-ingestion/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function previewContentFile(classroomId: string, file: File, title?: string, organization?: ImportOrganization) {
  const form = new FormData();
  form.append("classroomId", classroomId);
  if (title?.trim()) form.append("title", title.trim());
  form.append("file", file);
  if (organization) form.append("organization", organization);

  return apiRequest<ContentDraft>(
    "/api/content-ingestion/file-preview",
    {
      method: "POST",
      body: form,
    },
    {
      errorMessage: (status) => `Falha ao analisar o arquivo (${status}).`,
    },
  );
}

export function materializeContentDraft(classroomId: string, draft: ContentDraft) {
  const reviewedDraft = { ...draft };
  delete reviewedDraft.originalContent;
  return contentIngestionRequest<Journey>("/api/content-ingestion/materialize", {
    method: "POST",
    body: JSON.stringify({ classroomId, draft: reviewedDraft }),
  });
}
