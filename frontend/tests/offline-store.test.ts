import assert from "node:assert/strict";
import test from "node:test";
import {
  accountPrefix, decryptBytes, decryptPacket, encryptBytes, encryptPacket, expired, keyFor, packageKey,
  randomBytes, requiredBytes, validSnapshot, queueCompletion, pendingRevision, replayable, removePending, retainsReading, samePackageVersion, type OfflinePacket, type OfflineSnapshot,
} from "../lib/offline-store";

const snapshot = (schemaVersion: 1 | 2 | 3): OfflineSnapshot => ({
  schemaVersion,
  journey: { id: "j-1", title: "Jornada", modules: [{ id: "m", title: "Capítulo", contents: [{ id: "c-1" }] }] },
  contents: [{ id: "c-1", title: "Aula", description: null, state: "CURRENT", body: "# Aula\n\n![x](ramuvi-asset:a)",
    format: "MARKDOWN", sourceUrl: null, sourceLabel: null, copyProtected: false,
    ...(schemaVersion === 3 ? { availability: "FULL" as const, completionAllowed: true, revision: "a".repeat(64) } : {}) }],
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  ...(schemaVersion >= 2 ? { assets: [{ contentId: "c-1", assetId: "a", mimeType: "image/png", sizeBytes: 2048 }] } : {}),
});

async function sealed(schemaVersion: 1 | 2 | 3, password = "senha-offline-123") {
  const localKey = await packageKey("account-A", "j-1");
  const packet: OfflinePacket = { schemaVersion, localKey, ownerAccountId: "account-A", snapshot: snapshot(schemaVersion), pending: [] };
  const salt = randomBytes(16);
  const key = await keyFor(password, salt);
  return { row: await encryptPacket(packet, key, salt), packet, key };
}

test("v1, v2 and v3 packages open with the offline password", async () => {
  for (const version of [1, 2, 3] as const) {
    const { row, packet } = await sealed(version);
    const opened = await decryptPacket(row, "senha-offline-123");
    assert.deepEqual(opened.packet, packet);
  }
});

// Historical wire contracts, reconstructed from JourneyStudyService.java at
// a9a44a0^ (v1) and a9a44a0 (v2). The legacy API included resourceId in
// content details, full progress/module metadata and updatedAt.
test("historical v1/v2 DTOs open encrypted, retain pending IDs and never replay them as v3", async () => {
  for (const version of [1, 2] as const) {
    const old = snapshot(version);
    const resourceId = "00000000-0000-4000-8000-000000000071";
    const wire = {
      ...old,
      updatedAt: "2026-11-01T12:00:00Z",
      journey: {
        ...old.journey,
        description: null,
        progress: { completedContents: 0, totalContents: 2, percent: 0 },
        newlyUnlockedAchievements: [],
        releasedChapterCount: 1,
        modules: [{
          id: "m", title: "Capítulo", description: null,
          contents: [
            { id: "c-1", title: "Aula", description: null, state: "CURRENT", resourceId, hasExternalSource: false },
            { id: "locked", title: "Próxima aula", description: null, state: "LOCKED", resourceId: null, hasExternalSource: false },
          ],
        }],
      },
      contents: [{ ...old.contents[0], resourceId }],
    };
    const localKey = await packageKey("account-A", wire.journey.id);
    const packet: OfflinePacket = {
      schemaVersion: version, localKey, ownerAccountId: "account-A", snapshot: wire, pending: ["c-1"],
    };
    const salt = randomBytes(16);
    const key = await keyFor("senha-offline-123", salt);
    const row = await encryptPacket(packet, key, salt);
    const opened = (await decryptPacket(row, "senha-offline-123")).packet;
    assert.deepEqual(opened, packet);
    assert.equal(queueCompletion(opened, "c-1"), opened);
    assert.equal(replayable(opened, snapshot(3), "c-1"), false);
    assert.equal(replayable({ ...opened, schemaVersion: 3, snapshot: snapshot(3), pendingRevisions: {} }, snapshot(3), "c-1"), false);
    assert.equal(validSnapshot({ ...wire, contents: [{ ...wire.contents[0], documentJson: "{}" }] }, wire.journey.id), false);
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


test("v3 only queues eligible content and never substitutes a newer revision", async () => {
  const { packet } = await sealed(3);
  const queued = queueCompletion(packet, "c-1");
  assert.equal(pendingRevision(queued, "c-1"), "a".repeat(64));
  assert.equal(queueCompletion(queued, "c-1"), queued);
  assert.equal(replayable(queued, packet.snapshot, "c-1"), true);
  const newer = structuredClone(packet.snapshot);
  newer.contents[0].revision = "b".repeat(64);
  assert.equal(replayable(queued, newer, "c-1"), false);
  const refreshed = { ...queued, snapshot: newer };
  assert.equal(pendingRevision(refreshed, "c-1"), "a".repeat(64));
  assert.deepEqual(removePending(refreshed, "c-1").pending, []);
  for (const availability of ["PARTIAL", "ONLINE_ONLY"] as const) {
    const partial = { ...packet, snapshot: { ...packet.snapshot, contents: [{ ...packet.snapshot.contents[0], availability, completionAllowed: false, revision: null }] } };
    assert.equal(queueCompletion(partial, "c-1"), partial);
    assert.equal(replayable(queued, partial.snapshot, "c-1"), false);
  }
});

test("legacy pending IDs remain unverified after refresh and cannot queue new completion", async () => {
  const { packet } = await sealed(2);
  assert.equal(queueCompletion(packet, "c-1"), packet);
  const legacy = { ...packet, pending: ["c-1"] };
  assert.equal(replayable(legacy, snapshot(3), "c-1"), false);
  const migrated: OfflinePacket = { ...legacy, schemaVersion: 3, snapshot: snapshot(3), pendingRevisions: {} };
  assert.equal(replayable(migrated, migrated.snapshot, "c-1"), false);
  assert.equal(queueCompletion(migrated, "c-1"), migrated);
  assert.deepEqual(removePending(migrated, "c-1").pending, []);
});

test("v3 manifest rejects contradictory availability, payloads and invalid references", () => {
  const valid = snapshot(3);
  assert.equal(validSnapshot(valid, "j-1"), true);
  for (const change of [
    { availability: "PARTIAL" }, { availability: "ONLINE_ONLY" }, { revision: "bad" },
    { state: "LOCKED" }, { interactive: [] }, { documentJson: "{}" }, { completionAllowed: false },
  ]) {
    assert.equal(validSnapshot({ ...valid, contents: [{ ...valid.contents[0], ...change }] }, "j-1"), false);
  }
  assert.equal(validSnapshot({ ...valid, assets: [{ ...valid.assets![0], contentId: "locked" }] }, "j-1"), false);
  assert.equal(validSnapshot({ ...valid, contents: [...valid.contents, ...valid.contents] }, "j-1"), false);
  assert.equal(validSnapshot({ ...valid, expiresAt: "bad" }, "j-1"), false);
  assert.equal(expired({ expiresAt: "invalid" }), true);
});

test("decrypted pending map is validated and survives refresh and encryption", async () => {
  const { row, packet, key } = await sealed(3);
  const queued = queueCompletion(packet, "c-1");
  const updated = { ...queued, snapshot: { ...queued.snapshot, contents: [{ ...queued.snapshot.contents[0], revision: "b".repeat(64) }] } };
  const stored = await encryptPacket(updated, key, row.salt);
  assert.equal(pendingRevision((await decryptPacket(stored, "senha-offline-123")).packet, "c-1"), "a".repeat(64));
  const invalid = await encryptPacket({ ...updated, pendingRevisions: { "c-1": "bad" } }, key, row.salt);
  await assert.rejects(decryptPacket(invalid, "senha-offline-123"), /pacote local danificado/);
  await assert.rejects(decryptPacket({ ...stored, expiresAt: "2099-01-01" }, "senha-offline-123"), /pacote local danificado/);
});


test("manifest rejects missing identity and non-offline resource identifiers", () => {
  const valid = snapshot(3);
  assert.equal(validSnapshot({ ...valid, journey: { ...valid.journey, id: undefined } }, undefined as unknown as string), false);
  assert.equal(validSnapshot({ ...valid, contents: [{ ...valid.contents[0], resourceId: "online-resource" }] }, "j-1"), false);
});

test("interrupted update retains reading only if old content and media are unchanged", () => {
  const previous = snapshot(3);
  assert.equal(retainsReading(previous, structuredClone(previous)), true);
  for (const change of [{ body: "different" }, { copyProtected: true }, { availability: "ONLINE_ONLY" as const }]) {
    assert.equal(retainsReading(previous, { ...previous, contents: [{ ...previous.contents[0], ...change }] }), false);
  }
  assert.equal(retainsReading(previous, { ...previous, contents: [] }), false);
  assert.equal(retainsReading(previous, { ...previous, assets: [] }), false);
  const newer = structuredClone(previous);
  newer.contents[0].state = "COMPLETED";
  assert.equal(retainsReading(previous, newer), true);
});

test("CAS compares the observed package version, not the wall clock", async () => {
  const { row, packet, key } = await sealed(3);
  const next = { ...await encryptPacket(packet, key, row.salt), savedAt: row.savedAt };
  assert.equal(samePackageVersion(row, structuredClone(row)), true);
  assert.equal(samePackageVersion(row, next), false);
  assert.equal(samePackageVersion(row, undefined), false);
  assert.equal(samePackageVersion(undefined, undefined), true);
});
