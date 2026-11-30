import { apiFetch } from "./auth-api";
import { apiRequest } from "./http/client";

/**
 * Managed content media on the client (ADR-0081, docs/v0.13.0/MEDIA_SECURITY.md).
 *
 * Markdown references media as `![alt](ramuvi-asset:<uuid> "caption")`. A reader never
 * builds a public URL: it asks the resolver of ITS context, which fetches the bytes with the
 * same credential that authorized the body and returns a Blob shown through a `blob:` URL
 * (already allowed by img-src). The CSP is unchanged.
 */

export const ASSET_SCHEME = "ramuvi-asset:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fetches the bytes of one asset in the reader's own authorization context. */
export type AssetResolver = (assetId: string) => Promise<Blob>;

export class AssetUnavailableError extends Error {
  constructor(readonly status: number) {
    super("Imagem indisponível.");
    this.name = "AssetUnavailableError";
  }
}

/** The asset id of a managed image source, or null for anything else (never rendered). */
export function assetIdFromSrc(src: string | null | undefined): string | null {
  if (!src || !src.startsWith(ASSET_SCHEME)) return null;
  const id = src.slice(ASSET_SCHEME.length);
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** Markdown for a managed image. Empty alt marks a decorative image on purpose. */
export function assetMarkdown(assetId: string, alt: string, caption = ""): string {
  const safeAlt = alt.replace(/[\[\]\r\n]/g, " ").replace(/\s+/g, " ").trim();
  const safeCaption = caption.replace(/["\r\n]/g, " ").replace(/\s+/g, " ").trim();
  return `![${safeAlt}](${ASSET_SCHEME}${assetId}${safeCaption ? ` "${safeCaption}"` : ""})`;
}

async function blobFrom(path: string, init?: RequestInit, credentials: RequestCredentials = "include"): Promise<Blob> {
  let response: Response;
  try {
    response = await apiFetch(path, init, credentials);
  } catch {
    throw new AssetUnavailableError(0);
  }
  if (!response.ok) throw new AssetUnavailableError(response.status);
  return response.blob();
}

const segment = encodeURIComponent;

/** Teacher (owner): Library, Arena panel, Teach drafts and journey preview. */
export const teacherAssets: AssetResolver = (id) => blobFrom(`/api/media/assets/${segment(id)}`);

/** Projector and live students: media of the publication currently on stage. */
export function projectorAssets(code: string): AssetResolver {
  return (id) => blobFrom(`/api/projector/${segment(code)}/material/assets/${segment(id)}`, undefined, "omit");
}

/** Independent material grant in a live lesson: token never travels in the URL. */
export function lessonMaterialAssets(code: string, grantId: string, token: string): AssetResolver {
  return (id) => blobFrom(
    `/api/join/${segment(code)}/lesson-materials/${segment(grantId)}/assets/${segment(id)}`,
    { cache: "no-store", headers: { "X-Participant-Token": token } }, "omit");
}

/** Journey chapter read with a device study claim (header credential). */
export function journeyDeviceAssets(journeyId: string, contentId: string, token: string): AssetResolver {
  return (id) => blobFrom(
    `/api/learn/journeys/${segment(journeyId)}/contents/${segment(contentId)}/assets/${segment(id)}`,
    { headers: { "X-Study-Token": token } }, "omit");
}

/** Journey chapter read with the verified student account. */
export function journeyAccountAssets(journeyId: string, contentId: string): AssetResolver {
  return (id) => blobFrom(
    `/api/student-account/study/journeys/${segment(journeyId)}/contents/${segment(contentId)}/assets/${segment(id)}`);
}

/** Shared Library snapshot; the token travels in the body, never in the URL. */
export function sharedAssets(token: string): AssetResolver {
  return (id) => blobFrom(`/api/library/shares/preview/assets/${segment(id)}`,
    { method: "POST", body: JSON.stringify({ token }) });
}

/** Item saved in My Library. */
export function myLibraryAssets(itemId: string): AssetResolver {
  return (id) => blobFrom(`/api/student-account/library/items/${segment(itemId)}/assets/${segment(id)}`);
}

export type UploadedAsset = {
  id: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  reference: string;
};

export const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/svg+xml";

/** Teacher upload; the server validates the real format, limits and re-encodes. */
export function uploadContentAsset(file: Blob, signal?: AbortSignal): Promise<UploadedAsset> {
  const form = new FormData();
  form.set("file", file);
  return apiRequest<UploadedAsset>("/api/media/assets", { method: "POST", body: form, signal }, {
    errorMessage: (status) => status === 413
      ? "A imagem excede o tamanho máximo permitido."
      : `Não foi possível enviar a imagem (${status}).`,
  });
}

/** An image reference that is not managed media: never loaded, reported to the teacher (v0.13.1). */
export type ExternalImageReference = { alt: string; src: string; start: number; end: number };

type PositionedNode = { type: string; url?: string; alt?: string | null; children?: PositionedNode[];
  position?: { start: { offset?: number }; end: { offset?: number } } };

/**
 * Lists `![alt](url)` images whose destination is not `ramuvi-asset:` (code is ignored because
 * the CommonMark parser never produces image nodes inside code). Offsets allow the editor to
 * select the reference for replacement by an upload.
 */
export function externalImageReferences(markdown: string, parse: (value: string) => unknown): ExternalImageReference[] {
  const found: ExternalImageReference[] = [];
  const visit = (node: PositionedNode) => {
    if (node.type === "image" && !assetIdFromSrc(node.url ?? "")) {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start !== undefined && end !== undefined) found.push({ alt: node.alt ?? "", src: node.url ?? "", start, end });
    }
    node.children?.forEach(visit);
  };
  visit(parse(markdown) as PositionedNode);
  return found;
}
