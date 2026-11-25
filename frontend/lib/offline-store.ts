/**
 * Encrypted offline Journey packages (ADR-0073; v0.13.0 I8, ADR-0083).
 *
 * Same storage contract as the v0.12 reader: IndexedDB "ramuvi-offline-v1", one encrypted row
 * per (account, journey), PBKDF2-SHA256 (250k) → AES-GCM-256 with a user offline password that
 * never leaves the device. v0.13 adds package v2: chapter media are stored as separate rows,
 * encrypted with the same key; the package row is written only after every media row, so an
 * interrupted download never leaves a visible half package. v1 packages stay readable.
 */

export const DB_NAME = "ramuvi-offline-v1";
const DB_VERSION = 2;
const PACKAGES = "journeys";
const MEDIA = "media";
const enc = new TextEncoder();
const dec = new TextDecoder();

export type OfflineAssetRef = { contentId: string; assetId: string; mimeType: string; sizeBytes: number };
export type OfflineContent = {
  id: string; title: string; description: string | null; state: string; body: string | null;
  format: string | null; sourceUrl: string | null; sourceLabel: string | null; copyProtected: boolean;
};
export type OfflineSnapshot = {
  schemaVersion: 1 | 2;
  journey: { id: string; title: string; modules: { id: string; title: string; contents: { id: string }[] }[] };
  contents: OfflineContent[];
  expiresAt: string;
  assets?: OfflineAssetRef[];
};
export type OfflinePacket = {
  schemaVersion: 1 | 2;
  localKey: string;
  ownerAccountId: string;
  snapshot: OfflineSnapshot;
  pending: string[];
};
export type PackageRow = { id: string; salt: Uint8Array; iv: Uint8Array; payload: ArrayBuffer; expiresAt: string; savedAt: string };
type MediaRow = { id: string; packageId: string; iv: Uint8Array; payload: ArrayBuffer; mimeType: string };

export const SUPPORTED_SNAPSHOT_VERSIONS = [1, 2] as const;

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

/** Opens v1 and v2 packages; a wrong password or tampered row fails closed with one message. */
export async function decryptPacket(row: PackageRow, password: string): Promise<{ packet: OfflinePacket; key: CryptoKey }> {
  const key = await keyFor(password, row.salt);
  let packet: OfflinePacket;
  try {
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv as BufferSource }, key, row.payload);
    packet = JSON.parse(dec.decode(data)) as OfflinePacket;
  } catch {
    throw new Error("Senha incorreta ou pacote local danificado.");
  }
  if (!SUPPORTED_SNAPSHOT_VERSIONS.includes(packet.schemaVersion)
      || !SUPPORTED_SNAPSHOT_VERSIONS.includes(packet.snapshot?.schemaVersion)
      || packet.localKey !== row.id || !Array.isArray(packet.pending)) {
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
  return Date.parse(row.expiresAt) <= now;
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

export async function putPackage(row: PackageRow): Promise<void> {
  await transaction([PACKAGES], "readwrite", (tx) => { tx.objectStore(PACKAGES).put(row); });
}

export async function putMedia(row: MediaRow): Promise<void> {
  await transaction([MEDIA], "readwrite", (tx) => { tx.objectStore(MEDIA).put(row); });
}

export async function getMedia(packageId: string, assetId: string): Promise<MediaRow | undefined> {
  return transaction<MediaRow>([MEDIA], "readonly", (tx) => tx.objectStore(MEDIA).get(mediaRowId(packageId, assetId)));
}

/** Removes a package and every media row it owns, atomically. */
export async function deletePackage(id: string): Promise<void> {
  await transaction([PACKAGES, MEDIA], "readwrite", (tx) => {
    tx.objectStore(PACKAGES).delete(id);
    const index = tx.objectStore(MEDIA).index("packageId");
    const cursor = index.openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      tx.objectStore(MEDIA).delete(cursor.result.primaryKey);
      cursor.result.continue();
    };
  });
}

/** Media rows of a package not yet confirmed (interrupted download); never the package row. */
export async function deleteMediaOf(id: string): Promise<void> {
  await transaction([MEDIA], "readwrite", (tx) => {
    const cursor = tx.objectStore(MEDIA).index("packageId").openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      tx.objectStore(MEDIA).delete(cursor.result.primaryKey);
      cursor.result.continue();
    };
  });
}
