import assert from "node:assert/strict";
import test from "node:test";
import {
  accountPrefix, decryptBytes, decryptPacket, encryptBytes, encryptPacket, expired, keyFor, packageKey,
  randomBytes, requiredBytes, type OfflinePacket, type OfflineSnapshot,
} from "../lib/offline-store";

const snapshot = (schemaVersion: 1 | 2): OfflineSnapshot => ({
  schemaVersion,
  journey: { id: "j-1", title: "Jornada", modules: [{ id: "m", title: "Capítulo", contents: [{ id: "c-1" }] }] },
  contents: [{ id: "c-1", title: "Aula", description: null, state: "CURRENT", body: "# Aula\n\n![x](ramuvi-asset:a)",
    format: "MARKDOWN", sourceUrl: null, sourceLabel: null, copyProtected: false }],
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  ...(schemaVersion === 2 ? { assets: [{ contentId: "c-1", assetId: "a", mimeType: "image/png", sizeBytes: 2048 }] } : {}),
});

async function sealed(schemaVersion: 1 | 2, password = "senha-offline-123") {
  const localKey = await packageKey("account-A", "j-1");
  const packet: OfflinePacket = { schemaVersion, localKey, ownerAccountId: "account-A", snapshot: snapshot(schemaVersion), pending: [] };
  const salt = randomBytes(16);
  const key = await keyFor(password, salt);
  return { row: await encryptPacket(packet, key, salt), packet, key };
}

test("v1 packages (v0.12) and v2 packages (v0.13) both open with the offline password", async () => {
  for (const version of [1, 2] as const) {
    const { row, packet } = await sealed(version);
    const opened = await decryptPacket(row, "senha-offline-123");
    assert.deepEqual(opened.packet, packet);
  }
});

test("wrong password and tampering fail closed with the same message", async () => {
  const { row } = await sealed(2);
  await assert.rejects(decryptPacket(row, "outra-senha-qualquer"), /Senha incorreta ou pacote local danificado/);
  const tampered = new Uint8Array(row.payload.slice(0));
  tampered[0] ^= 1;
  await assert.rejects(decryptPacket({ ...row, payload: tampered.buffer }, "senha-offline-123"), /Senha incorreta/);
});

test("a package moved to another key slot (another account) is refused", async () => {
  const { row } = await sealed(2);
  const otherSlot = { ...row, id: await packageKey("account-B", "j-1") };
  await assert.rejects(decryptPacket(otherSlot, "senha-offline-123"), /Senha incorreta/);
  assert.notEqual(await accountPrefix("account-A"), await accountPrefix("account-B"));
  assert.equal(await accountPrefix("account-A"), await accountPrefix("account-A"));
  assert.doesNotMatch(await accountPrefix("account-A"), /account/);
});

test("media is encrypted separately with the package key", async () => {
  const { key } = await sealed(2);
  const image = new Uint8Array([137, 80, 78, 71, 1, 2, 3]).buffer;
  const media = await encryptBytes(image, key);
  assert.notDeepEqual(new Uint8Array(media.payload), new Uint8Array(image));
  assert.deepEqual(new Uint8Array(await decryptBytes(media.iv, media.payload, key)), new Uint8Array(image));
  const otherKey = await keyFor("senha-de-outra-conta", randomBytes(16));
  await assert.rejects(decryptBytes(media.iv, media.payload, otherKey));
});

test("space estimate includes media and expiry follows the server deadline", () => {
  assert.ok(requiredBytes(snapshot(2)) > requiredBytes(snapshot(1)));
  assert.equal(expired({ expiresAt: "2026-01-01T00:00:00Z" }, Date.parse("2026-01-02T00:00:00Z")), true);
  assert.equal(expired({ expiresAt: "2026-01-03T00:00:00Z" }, Date.parse("2026-01-02T00:00:00Z")), false);
});
