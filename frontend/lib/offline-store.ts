/**
 * Encrypted offline Journey packages (ADR-0073; v0.13.0 I8, ADR-0083).
 *
 * Same storage contract as the v0.12 reader: IndexedDB "ramuvi-offline-v1", one encrypted row
 * per (account, journey), PBKDF2-SHA256 (250k) → AES-GCM-256 with a user offline password that
 * never leaves the device. v0.13 adds package v2: chapter media are stored as separate rows,
 * encrypted with the same key; the manifest and staged media commit atomically, so an
 * interrupted download never leaves a visible half package. v1/v2 packages stay readable; v3 binds pending completion to its original revision.
 */

export const DB_NAME = "ramuvi-offline-v1";
const DB_VERSION = 2;
const PACKAGES = "journeys";
const MEDIA = "media";
const enc = new TextEncoder();
const dec = new TextDecoder();

export type OfflineAssetRef = { contentId: string; assetId: string; mimeType: string; sizeBytes: number };
export type OfflineAvailability = "FULL" | "PARTIAL" | "ONLINE_ONLY";
export type OfflineContent = {
  id: string; title: string; description: string | null; state: string; body: string | null;
  format: string | null; sourceUrl: string | null; sourceLabel: string | null; copyProtected: boolean;
  availability?: OfflineAvailability; completionAllowed?: boolean; revision?: string | null; notice?: string | null;
};
export type OfflineSnapshot = {
  schemaVersion: 1 | 2 | 3;
  journey: { id: string; title: string; modules: { id: string | null; title: string; contents: { id: string }[] }[] };
  contents: OfflineContent[];
  expiresAt: string;
  assets?: OfflineAssetRef[];
};
export type OfflinePacket = {
  schemaVersion: 1 | 2 | 3;
  localKey: string;
  ownerAccountId: string;
  snapshot: OfflineSnapshot;
  pending: string[];
  /** Retain original revisions across refresh; legacy pending IDs intentionally have none. */
  pendingRevisions?: Record<string, string>;
  /** Known loss of released text: retain encrypted pending evidence, block reading until refresh. */
  readingBlocked?: boolean;
};
export type PackageRow = { id: string; salt: Uint8Array; iv: Uint8Array; payload: ArrayBuffer; expiresAt: string; savedAt: string };
export type MediaRow = { id: string; packageId: string; iv: Uint8Array; payload: ArrayBuffer; mimeType: string };

export const SUPPORTED_SNAPSHOT_VERSIONS = [1, 2, 3] as const;
const REVISION = /^[0-9a-f]{64}$/;
const TEXT_FORMATS = new Set(["MARKDOWN", "TEXT", "PLAIN_TEXT"]);
const STATES = new Set(["CURRENT", "AVAILABLE", "COMPLETED"]);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nonempty(value: unknown): value is string { return typeof value === "string" && value.length > 0; }
function nullableString(value: unknown): boolean { return value === null || typeof value === "string"; }

/** Strict v3 boundary, shared by network and decrypted storage. Older packets keep
 * their historical shape but are never eligible for automatic replay. */
export function validSnapshot(value: unknown, journeyId: string): value is OfflineSnapshot {
  if (!nonempty(journeyId) || !record(value) || !SUPPORTED_SNAPSHOT_VERSIONS.includes(value.schemaVersion as 1 | 2 | 3)
      || !record(value.journey) || value.journey.id !== journeyId || !nonempty(value.journey.title)
      || !Array.isArray(value.journey.modules) || !Array.isArray(value.contents)
      || value.contents.length === 0 || value.contents.length > 80
      || typeof value.expiresAt !== "string" || !Number.isFinite(Date.parse(value.expiresAt))) return false;
  const stageIds = new Set<string>();
  for (const chapter of value.journey.modules) {
    if (!record(chapter) || !Array.isArray(chapter.contents)) return false;
    for (const stage of chapter.contents) {
      if (!record(stage) || !nonempty(stage.id) || stageIds.has(stage.id)) return false;
      stageIds.add(stage.id);
    }
  }
  const contents = new Map<string, Record<string, unknown>>();
  let characters = 0;
  for (const content of value.contents) {
    if (!record(content) || !nonempty(content.id) || !stageIds.has(content.id) || contents.has(content.id)
        || !nonempty(content.title) || !STATES.has(content.state as string)
        || !nullableString(content.body) || !nullableString(content.format)
        || typeof content.copyProtected !== "boolean") return false;
    // Never accept online simulator payloads inside the offline DTO, including in legacy packets.
    if ("documentJson" in content || (content.interactive !== undefined
        && (!Array.isArray(content.interactive) || content.interactive.length !== 0))) return false;
    if (value.schemaVersion === 3) {
      if ("resourceId" in content || "interactive" in content || "interactiveStatus" in content || "interactiveNotice" in content
          || !["FULL", "PARTIAL", "ONLINE_ONLY"].includes(content.availability as string)
          || typeof content.completionAllowed !== "boolean") return false;
      if (content.availability === "ONLINE_ONLY") {
        if (content.body !== null || content.format !== null || content.sourceUrl !== null || content.sourceLabel !== null) return false;
      } else if (!nonempty(content.body) || !TEXT_FORMATS.has(content.format as string)) return false;
      if (content.completionAllowed) {
        if (content.availability !== "FULL" || typeof content.revision !== "string" || !REVISION.test(content.revision)) return false;
      } else if (content.revision !== null) return false;
    }
    characters += typeof content.body === "string" ? content.body.length : 0;
    if (characters > 2_000_000) return false;
    contents.set(content.id, content);
  }
  if (value.schemaVersion === 3 && ![...contents.values()].some((item) => item.availability !== "ONLINE_ONLY")) return false;
  if (value.assets !== undefined && !Array.isArray(value.assets)) return false;
  if (value.schemaVersion === 3 && !Array.isArray(value.assets)) return false;
  let bytes = 0;
  for (const asset of (value.assets as unknown[] | undefined) ?? []) {
    if (!record(asset) || !nonempty(asset.contentId) || !nonempty(asset.assetId)
        || !nonempty(asset.mimeType) || !asset.mimeType.startsWith("image/")
        || typeof asset.sizeBytes !== "number" || !Number.isSafeInteger(asset.sizeBytes) || asset.sizeBytes <= 0) return false;
    const content = contents.get(asset.contentId);
    if (!content || content.format !== "MARKDOWN" || content.availability === "ONLINE_ONLY") return false;
    bytes += asset.sizeBytes;
    if (bytes > 50 * 1024 * 1024) return false;
  }
  return true;
}

/** The old copy may remain readable on a failed refresh only while all of its
 * previously readable text and media remain authorized unchanged. */
export function retainsReading(previous: OfflineSnapshot, latest: OfflineSnapshot): boolean {
  const next = new Map(latest.contents.map(content => [content.id, content]));
  for (const content of previous.contents) {
    if (content.availability === "ONLINE_ONLY" || !content.body) continue;
    const current = next.get(content.id);
    if (!current || current.availability === "ONLINE_ONLY"
        || current.body !== content.body || current.format !== content.format
        || current.copyProtected !== content.copyProtected
        || current.sourceUrl !== content.sourceUrl || current.sourceLabel !== content.sourceLabel) return false;
  }
  return (previous.assets ?? []).every(asset => (latest.assets ?? []).some(current =>
    current.contentId === asset.contentId && current.assetId === asset.assetId
    && current.mimeType === asset.mimeType && current.sizeBytes === asset.sizeBytes));
}

export function completionRevision(snapshot: OfflineSnapshot, contentId: string): string | undefined {
  if (snapshot.schemaVersion !== 3) return undefined;
  const item = snapshot.contents.find((content) => content.id === contentId);
  return item?.availability === "FULL" && item.completionAllowed === true
    && typeof item.revision === "string" && REVISION.test(item.revision) ? item.revision : undefined;
}

export function pendingRevision(packet: OfflinePacket, contentId: string): string | undefined {
  if (packet.schemaVersion !== 3 || !packet.pending.includes(contentId)) return undefined;
  const revision = packet.pendingRevisions && Object.hasOwn(packet.pendingRevisions, contentId)
    ? packet.pendingRevisions[contentId] : undefined;
  return revision && REVISION.test(revision) ? revision : undefined;
}

export function queueCompletion(packet: OfflinePacket, contentId: string): OfflinePacket {
  const revision = completionRevision(packet.snapshot, contentId);
  if (!revision || packet.pending.includes(contentId) || packet.snapshot.contents.find((item) => item.id === contentId)?.state === "COMPLETED") return packet;
  return { ...packet, pending: [...packet.pending, contentId],
    pendingRevisions: { ...packet.pendingRevisions, [contentId]: revision } };
}

export function removePending(packet: OfflinePacket, contentId: string): OfflinePacket {
  const revisions = { ...packet.pendingRevisions };
  delete revisions[contentId];
  return { ...packet, pending: packet.pending.filter((id) => id !== contentId),
    ...(packet.schemaVersion === 3 ? { pendingRevisions: revisions } : {}) };
}

export function replayable(packet: OfflinePacket, latest: OfflineSnapshot, contentId: string): boolean {
  const original = pendingRevision(packet, contentId);
  return !!original && original === completionRevision(latest, contentId);
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Opaque per-account namespace: students sharing a device never overwrite each other's copy. */
export async function accountPrefix(accountId: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(accountId)));
}

export async function packageKey(accountId: string, journeyId: string): Promise<string> {
  return `${await accountPrefix(accountId)}:${journeyId}`;
}

export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export async function keyFor(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: 250_000, hash: "SHA-256" }, base,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptPacket(packet: OfflinePacket, key: CryptoKey, salt: Uint8Array): Promise<PackageRow> {
  const iv = randomBytes(12);
  const payload = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, enc.encode(JSON.stringify(packet)));
  return { id: packet.localKey, salt, iv, payload, expiresAt: packet.snapshot.expiresAt, savedAt: new Date().toISOString() };
}

/** Opens v1–v3 packages; a wrong password or tampered row fails closed with one message. */
export async function decryptPacket(row: PackageRow, password: string): Promise<{ packet: OfflinePacket; key: CryptoKey }> {
  const key = await keyFor(password, row.salt);
  let packet: OfflinePacket;
  try {
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv as BufferSource }, key, row.payload);
    packet = JSON.parse(dec.decode(data)) as OfflinePacket;
  } catch {
    throw new Error("Senha incorreta ou pacote local danificado.");
  }
  if (!record(packet) || !SUPPORTED_SNAPSHOT_VERSIONS.includes(packet.schemaVersion)
      || !validSnapshot(packet.snapshot, packet.snapshot?.journey?.id)
      || packet.schemaVersion !== packet.snapshot.schemaVersion
      || !nonempty(packet.ownerAccountId) || packet.localKey !== row.id
      || row.id !== await packageKey(packet.ownerAccountId, packet.snapshot.journey.id)
      || row.expiresAt !== packet.snapshot.expiresAt || !Array.isArray(packet.pending)
      || (packet.readingBlocked !== undefined && typeof packet.readingBlocked !== "boolean")
      || packet.pending.some((id) => !nonempty(id)) || new Set(packet.pending).size !== packet.pending.length
      || (packet.pendingRevisions !== undefined && (packet.schemaVersion !== 3 || !record(packet.pendingRevisions)
        || Object.entries(packet.pendingRevisions).some(([id, revision]) => !packet.pending.includes(id)
          || typeof revision !== "string" || !REVISION.test(revision))))) {
    throw new Error("Senha incorreta ou pacote local danificado.");
  }
  return { packet, key };
}

export async function encryptBytes(bytes: ArrayBuffer, key: CryptoKey): Promise<{ iv: Uint8Array; payload: ArrayBuffer }> {
  const iv = randomBytes(12);
  return { iv, payload: await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, bytes) };
}

export async function decryptBytes(iv: Uint8Array, payload: ArrayBuffer, key: CryptoKey): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, payload);
}

export function expired(row: Pick<PackageRow, "expiresAt">, now = Date.now()): boolean {
  const deadline = Date.parse(row.expiresAt);
  return !Number.isFinite(deadline) || deadline <= now;
}

/** Bytes a v2 package needs; the download stops before writing when the device lacks room. */
export function requiredBytes(snapshot: OfflineSnapshot): number {
  const text = snapshot.contents.reduce((total, content) => total + (content.body?.length ?? 0) * 2, 0);
  const media = (snapshot.assets ?? []).reduce((total, asset) => total + asset.sizeBytes, 0);
  return text + media + 1024 * 1024;
}

export function mediaRowId(packageId: string, assetId: string): string {
  return `${packageId}|${assetId}`;
}

// ---------------------------------------------------------------- IndexedDB (browser only)

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PACKAGES)) db.createObjectStore(PACKAGES, { keyPath: "id" });
      if (!db.objectStoreNames.contains(MEDIA)) {
        db.createObjectStore(MEDIA, { keyPath: "id" }).createIndex("packageId", "packageId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Armazenamento indisponível."));
    request.onblocked = () => reject(new Error("Feche outras abas da Ramuvi antes de continuar."));
  });
}

async function transaction<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const request = work(tx);
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error("Falha no armazenamento local."));
      tx.onabort = () => reject(tx.error ?? new Error("Operação local cancelada."));
    });
  } finally {
    db.close();
  }
}

export async function listPackages(): Promise<PackageRow[]> {
  const rows = (await transaction<PackageRow[]>([PACKAGES], "readonly", (tx) => tx.objectStore(PACKAGES).getAll())) ?? [];
  return rows.sort((left, right) => Date.parse(left.savedAt) - Date.parse(right.savedAt));
}

export async function getPackage(id: string): Promise<PackageRow | undefined> {
  return transaction<PackageRow>([PACKAGES], "readonly", (tx) => tx.objectStore(PACKAGES).get(id));
}

/** Each encryption produces a fresh IV. Compare the exact previously observed row
 * within the IndexedDB write transaction; stale tabs must never overwrite it. */
export function samePackageVersion(left: PackageRow | undefined, right: PackageRow | undefined): boolean {
  if (!left || !right) return left === right;
  return left.id === right.id && left.iv.length === right.iv.length
    && left.iv.every((value, index) => value === right.iv[index]);
}

export class OfflinePackageConflict extends Error {
  constructor(message = "Pacote alterado em outra aba. Desbloqueie novamente para continuar.") {
    super(message);
    this.name = "OfflinePackageConflict";
  }
}

/** Serialize whole multi-step mutations across modern tabs, not just individual
 * IndexedDB writes. CAS below remains authoritative for older clients/fallback. */
export async function withPackageWrite<T>(id: string, work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return work();
  return navigator.locks.request("ramuvi-offline:" + id, { mode: "exclusive", ifAvailable: true }, async lock => {
    if (!lock) throw new OfflinePackageConflict("Pacote em uso em outra aba. Aguarde a operação e desbloqueie novamente.");
    return work();
  });
}

async function changePackage(id: string, expected: PackageRow | undefined,
                             work: (tx: IDBTransaction) => void): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([PACKAGES, MEDIA], "readwrite");
      let failure: unknown;
      const request = tx.objectStore(PACKAGES).get(id);
      request.onsuccess = () => {
        if (!samePackageVersion(request.result, expected)) {
          failure = new OfflinePackageConflict();
          tx.abort();
          return;
        }
        try { work(tx); }
        catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("Operação local cancelada."));
      tx.onerror = (event) => {
        // A request may report QuotaExceededError before the transaction aborts.
        const request = event.target as IDBRequest | null;
        failure ??= request?.error ?? tx.error;
      };
    });
  } finally { db.close(); }
}

export async function putPackage(row: PackageRow, expected: PackageRow): Promise<void> {
  await changePackage(row.id, expected, (tx) => { tx.objectStore(PACKAGES).put(row); });
}

/** Commit manifest and staged encrypted media together. No partial rows on error,
 * no overwrite by another tab, and no unreferenced media after success. */
export async function commitSnapshot(row: PackageRow, assets: OfflineAssetRef[],
                                     staged: MediaRow[], expected: PackageRow | undefined): Promise<void> {
  const keep = new Set(assets.map((asset) => mediaRowId(row.id, asset.assetId)));
  await changePackage(row.id, expected, (tx) => {
    tx.objectStore(PACKAGES).put(row);
    const store = tx.objectStore(MEDIA);
    for (const media of staged) store.put(media);
    const cursor = store.index("packageId").openKeyCursor(IDBKeyRange.only(row.id));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      if (!keep.has(String(cursor.result.primaryKey))) store.delete(cursor.result.primaryKey);
      cursor.result.continue();
    };
  });
}

export async function getMedia(packageId: string, assetId: string): Promise<MediaRow | undefined> {
  return transaction<MediaRow>([MEDIA], "readonly", (tx) => tx.objectStore(MEDIA).get(mediaRowId(packageId, assetId)));
}

/** Removes only the observed package and its media, atomically. */
export async function deletePackage(row: PackageRow): Promise<void> {
  await changePackage(row.id, row, (tx) => {
    tx.objectStore(PACKAGES).delete(row.id);
    const cursor = tx.objectStore(MEDIA).index("packageId").openKeyCursor(IDBKeyRange.only(row.id));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      tx.objectStore(MEDIA).delete(cursor.result.primaryKey);
      cursor.result.continue();
    };
  });
}
