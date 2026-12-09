import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd(), "..");
const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
  version: string;
};
const lock = JSON.parse(
  readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8"),
) as { version: string; packages: Record<string, { version?: string }> };
const pom = readFileSync(resolve(root, "backend/pom.xml"), "utf8");
const metadata = readFileSync(resolve(root, "scripts/release/check-metadata.sh"), "utf8");
const gate = readFileSync(resolve(root, "scripts/release/release-gate.sh"), "utf8");
const verifier = readFileSync(resolve(root, "scripts/release/verify-backup.sh"), "utf8");
const v08Contract = readFileSync(
  resolve(root, "scripts/release/verify-v0.8-contract.sh"),
  "utf8",
);
const v09Contract = readFileSync(
  resolve(root, "scripts/release/verify-v0.9-contract.sh"),
  "utf8",
);
const v010Contract = readFileSync(
  resolve(root, "scripts/release/verify-v0.10-contract.sh"),
  "utf8",
);
const v011Contract = readFileSync(
  resolve(root, "scripts/release/verify-v0.11-contract.sh"),
  "utf8",
);
const v012Contract = readFileSync(
  resolve(root, "scripts/release/verify-v0.12-contract.sh"),
  "utf8",
);
const rollbackRehearsal = readFileSync(
  resolve(root, "scripts/release/rehearse-v09-v010-rollback.sh"),
  "utf8",
);
const v011RollbackRehearsal = readFileSync(
  resolve(root, "scripts/release/rehearse-v010-v011-rollback.sh"),
  "utf8",
);
const license = readFileSync(resolve(root, "LICENSE"), "utf8");
const licensingHistory = readFileSync(resolve(root, "LICENSING_HISTORY.md"), "utf8");

function backendVersion(): string {
  const match = pom.match(
    /<artifactId>ramuvi-api<\/artifactId>\s*<version>([^<]+)<\/version>/,
  );
  assert.ok(match, "backend version should be readable from pom.xml");
  return match[1];
}

test("release manifests and version derivation stay aligned", () => {
  const version = backendVersion();

  assert.equal(pkg.version, version);
  assert.equal(version, "0.14.0");

  assert.equal(lock.version, version);
  assert.equal(lock.packages[""]?.version, version);

  assert.match(metadata, /EXPECTED_VERSION="\$\{ARENA_RELEASE_VERSION:-\}"/);
  assert.match(metadata, /EXPECTED_VERSION="\$\{EXPECTED_VERSION:-\$backend_version\}"/);
  assert.match(gate, /RELEASE_VERSION="\$\{ARENA_RELEASE_VERSION:-\}"/);
  assert.match(gate, /artifactId>ramuvi-api/);
});

test("release gate maps V76 to the v0.13.0 heir contract before V75", () => {
  // v0.13.0 (ADR-0081): media metadata; the v0.12.7 branch stays for its own candidates.
  assert.match(gate, /V76__content_assets\.sql/);
  assert.match(gate, /verify-v0\.13\.0-contract\.sh/);
  assert.match(gate, /expected_schema_version=76/);
  assert.match(gate, /RELEASE_VERSION" == "0\.13\.0"/);
  assert.ok(gate.indexOf("V76__") < gate.indexOf("V75__classroom"), "V76 must be checked before V75");
  // v0.13.1 shares head V76: the version selects its own contract; anything else fails closed.
  assert.match(gate, /0\.13\.1\) "\$SCRIPT_DIR\/verify-v0\.13\.1-contract\.sh" ;;/);
  assert.match(gate, /0\.13\.2\) "\$SCRIPT_DIR\/verify-v0\.13\.2-contract\.sh" ;;/);
  assert.match(gate, /0\.13\.3\) "\$SCRIPT_DIR\/verify-v0\.13\.3-contract\.sh" ;;/);
  assert.match(gate, /\*\) fail "schema V76 exige artefatos 0\.13\.0, 0\.13\.1, 0\.13\.2 ou 0\.13\.3/);
});

test("release gate maps V75 to the v0.12.7 heir contract and its exact schema head", () => {
  // v0.12.7 (ADR-0079): V74/V75 used to fall into the V73 branch.
  assert.match(gate, /V75__classroom_join_link_recoverable_secret\.sql/);
  assert.match(gate, /verify-v0\.12\.7-contract\.sh/);
  assert.match(gate, /expected_schema_version=75/);
  assert.match(gate, /RELEASE_VERSION" == "0\.12\.7"/);
  assert.ok(gate.indexOf("V75__") < gate.indexOf("V73__library"), "V75 must be checked before V73");
});

test("release gate uses v0.11/V67 while preserving earlier v0.11 and v0.10 contract checks", () => {
  assert.match(gate, /verify-v0\.11-contract\.sh/);
  assert.match(gate, /expected_schema_version=68/);
  assert.match(gate, /verify-v0\.12-contract\.sh/);
  assert.match(gate, /expected_schema_version=67/);
  assert.match(gate, /expected_schema_version=66/);
  assert.match(gate, /expected_schema_version=61/);
  assert.match(gate, /expected_schema_version=60/);
  assert.match(gate, /expected_schema_version=59/);
  assert.match(gate, /expected_schema_version=58/);
  assert.match(gate, /verify-v0\.10-contract\.sh/);
  assert.match(gate, /expected_schema_version=56/);
  assert.match(gate, /verify-v0\.9-contract\.sh/);
  assert.match(gate, /expected_schema_version=48/);
  assert.match(gate, /verify-v0\.8-contract\.sh/);
  assert.match(gate, /expected_schema_version=38/);

  assert.match(verifier, /latest_migration/);
  assert.match(verifier, /EXPECTED_SCHEMA_VERSION="\$\{ARENA_SCHEMA_VERSION:-\$latest_migration\}"/);
  assert.match(verifier, /learning_intervention_cycles draw_session_settings draw_attempts/);
  assert.match(verifier, /arena_session_resource_placements learner_confidence/);
  assert.match(verifier, /reversal_request_id/);
  assert.match(verifier, /interaction_shadow_observations/);
  assert.match(v010Contract, /verify-v0\.9-contract\.sh/);
  assert.match(v010Contract, /\{49\.\.56\}/);
  assert.match(v010Contract, /learner_confidence/);
  assert.match(v09Contract, /V48__learning_core_release_gate\.sql/);
  assert.match(v09Contract, /physicalLegacyRemovalReady/);
});

test("final v0.11.1 release requires 0.11.1, signed 11.6 attestation and validated backup", () => {
  assert.match(gate, /RELEASE_VERSION" == "0\.11\.1"/);
  assert.match(gate, /--attestation/);
  assert.match(gate, /v011-readiness\.py/);
  assert.match(gate, /--candidate "\$head_sha"/);
  assert.match(gate, /--ci-run-id "\$run_id"/);
  assert.match(v011Contract, /verify-v0\.10-contract\.sh/);
  assert.match(v011Contract, /V011_LAST_MIGRATION=67/);
  assert.match(v011Contract, /--check-template/);
  assert.ok(v011Contract.includes(String.raw`0\.11\.[01]`));
  assert.match(verifier, /arena_material_publications/);
  assert.match(verifier, /uq_arena_material_active_session/);
  assert.match(verifier, /arena_material_section_commands/);
  assert.match(verifier, /journey_overwrite_snapshots/);
  assert.match(verifier, /idx_journey_overwrite_snapshots_history/);
});

test("stable v0.12 requires a version-specific gate and verified identity foundations", () => {
  assert.match(gate, /RELEASE_VERSION" == "0\.12\.0"/);
  assert.match(gate, /--expected-version 0\.12\.0/);
  assert.match(gate, /ARENA_SOURCE_SCHEMA_VERSION/);
  assert.match(gate, /verify-backup\.sh/);
  assert.match(v012Contract, /V68__student_account_foundation\.sql/);
  assert.match(v012Contract, /verify-v0\.11-contract\.sh/);
  assert.match(v012Contract, /uk_student_account_external_identity/);
  assert.match(v012Contract, /ck_student_invite_hash/);
});

test("v0.10-to-v0.11 rollback uses immutable tag, synthetic fixtures and isolated backup", () => {
  assert.match(v011RollbackRehearsal, /git archive v0\.10\.0 backend\//);
  assert.match(v011RollbackRehearsal, /docker network create/);
  assert.match(v011RollbackRehearsal, /CANDIDATE_IMAGE_FROM_CURRENT_SOURCE=ok/);
  assert.match(v011RollbackRehearsal, /sha256sum --check v56\.dump\.sha256/);
  assert.match(v011RollbackRehearsal, /UPGRADE_V56_TO_V58_PRESERVES_IDS_AND_XP/);
  assert.match(v011RollbackRehearsal, /BACKWARD_RESTORE_V56_AND_ORIGINAL_V010_API_READY/);
  assert.match(v011RollbackRehearsal, /trap cleanup EXIT/);
  assert.doesNotMatch(v011RollbackRehearsal, /docker compose down/);
  assert.doesNotMatch(v011RollbackRehearsal, /restore-postgres\.sh/);
});

test("final v0.10 release cannot ship prerelease metadata or missing backup", () => {
  assert.match(gate, /RELEASE_VERSION.*!= "0\.10\.0"/);
  assert.match(gate, /\[\[ "\$branch" == "main" \]\]/);
  assert.match(gate, /ci_sha.*head_sha/);
  assert.match(gate, /--backup/);
  assert.match(gate, /verify-backup\.sh/);
});

test("v0.9-to-v0.10 rollback uses immutable tag, synthetic fixtures and isolated backup", () => {
  assert.match(rollbackRehearsal, /git archive v0\.9\.0 backend\//);
  assert.match(rollbackRehearsal, /docker network create/);
  assert.match(rollbackRehearsal, /CANDIDATE_IMAGE_FROM_CURRENT_SOURCE=ok/);
  assert.match(rollbackRehearsal, /sha256sum --check v48\.dump\.sha256/);
  assert.match(rollbackRehearsal, /UPGRADE_V48_TO_V56_PRESERVES_IDS_AND_XP/);
  assert.match(rollbackRehearsal, /BACKWARD_RESTORE_V48_AND_ORIGINAL_V09_API_READY/);
  assert.match(rollbackRehearsal, /trap cleanup EXIT/);
  assert.doesNotMatch(rollbackRehearsal, /docker compose down/);
  assert.doesNotMatch(rollbackRehearsal, /restore-postgres\.sh/);
});

test("proprietary licensing boundary from v0.5 remains explicit", () => {
  assert.match(license, /^Arena Dev Proprietary License/m);
  assert.doesNotMatch(license, /^MIT License$/m);
  assert.match(licensingHistory, /v0\.1\.x.*v0\.4\.x.*Arena Dev Community/s);
  assert.match(licensingHistory, /primeiro commit da linha `v0\.5`.*Arena Dev proprietário/s);
  assert.match(licensingHistory, /ccfb7f937e7ac7db330cfa5e54c3e3816b69962f/);
  assert.match(v09Contract, /Arena Dev Proprietary License/);
  assert.match(v09Contract, /LICENSING_HISTORY\.md/);
});

test("historical v0.8 semantic-library contract remains protected", () => {
  assert.match(verifier, /learning_resource_tags/);
  assert.match(verifier, /resource_snapshot_revision/);
  assert.match(v08Contract, /CanonicalDocument/);
  assert.match(v08Contract, /refresh-resource/);
  assert.match(v08Contract, /LibraryContentViews/);
});

test("v0.12.2 gate recognizes additive V73 and keeps the four switches OFF", () => {
  const contract = readFileSync(resolve(root, "scripts/release/verify-v0.12.2-contract.sh"), "utf8");
  assert.match(gate, /verify-v0\.12\.2-contract\.sh/);
  assert.match(gate, /expected_schema_version=73/);
  assert.match(gate, /readiness_args\+=\(--expected-version "\$RELEASE_VERSION"\)/);
  assert.match(verifier, /restore V73/);
  for (const flag of ["APP_CLASSROOM_HUB_ENABLED", "APP_LIVE_MEMBER_JOIN_ENABLED", "APP_LIBRARY_SHARING_ENABLED", "APP_LIBRARY_PERSONAL_ENABLED"]) {
    assert.match(contract, new RegExp(flag));
  }
});

test("v0.12.3 gate inherits V73 and adds fail-closed account isolation without schema change", () => {
  const contract = readFileSync(resolve(root, "scripts/release/verify-v0.12.3-contract.sh"), "utf8");
  const readiness = readFileSync(resolve(root, "scripts/release/v011-readiness.py"), "utf8");
  assert.match(gate, /verify-v0\.12\.3-contract\.sh/);
  assert.match(contract, /verify-v0\.12\.2-contract\.sh/);
  assert.match(contract, /fetchAllStudyLiveSessions/);
  assert.match(contract, /StudentAccountSessionUnavailable/);
  assert.match(readiness, /V0123_REQUIRED = V0122_REQUIRED/);
  assert.match(readiness, /v0\.12\.2 — isolated Compose, Chromium and WebKit/);
  assert.match(contract, /--expected-version 0\.12\.3/);
});

test("V83 is checked before V82, V81, V79, V78 and V76 and requires the exact v0.13.4 contract", () => {
  assert.match(gate, /V78__journey_interactive_bindings\.sql/);
  assert.match(gate, /verify-v0\.13\.4-contract\.sh/);
  assert.match(gate, /expected_schema_version=81/);
  assert.ok(gate.indexOf("V84__") >= 0 && gate.indexOf("V84__") < gate.indexOf("V83__"));
  assert.match(gate, /verify-v0\.13\.5-contract\.sh/);
  assert.ok(gate.indexOf("V83__") >= 0 && gate.indexOf("V83__") < gate.indexOf("V82__"));
  assert.ok(gate.indexOf("V82__") >= 0 && gate.indexOf("V82__") < gate.indexOf("V81__"));
  assert.ok(gate.indexOf("V81__") < gate.indexOf("V80__"));
  assert.match(gate, /expected_schema_version=80/);
  assert.ok(gate.indexOf("V80__") < gate.indexOf("V79__"));
  assert.match(gate, /expected_schema_version=79/);
  assert.match(gate, /expected_schema_version=78/);
  assert.ok(gate.indexOf("V79__") < gate.indexOf("V78__"));
  assert.ok(gate.indexOf("V78__") < gate.indexOf("V76__"));
});

test("V86 candidate checks the full predecessor chain and retains operational approval", () => {
  assert.ok(gate.indexOf("V86__") >= 0 && gate.indexOf("V86__") < gate.indexOf("V84__"));
  assert.match(gate, /expected_schema_version=86/);
  assert.match(gate, /verify-v0\.13\.6-contract\.sh/);
  const contract = readFileSync(resolve(root, "scripts/release/verify-v0.13.6-contract.sh"), "utf8");
  assert.match(contract, /verify-v0\.13\.5-contract\.sh/);
  assert.match(contract, /V85__live_lesson_material_grants/);
  assert.match(contract, /V86__word_cloud_response_capacity/);
  assert.match(contract, /--check-template/);
});

test("v0.14 candidate pins V92 and requires fail-closed production approval", () => {
  const contract = readFileSync(resolve(root, "scripts/release/verify-v0.14.0-contract.sh"), "utf8");
  const ci = readFileSync(resolve(root, ".github/workflows/ci.yml"), "utf8");
  assert.match(contract, /verify-v0\.13\.7-contract\.sh/);
  assert.match(contract, /V87__expand_classroom_symbols\.sql/);
  assert.match(ci, /verify-v0\.14\.0-contract\.sh/);
  assert.match(gate, /if \[\[ "\$RELEASE_VERSION" == "0\.14\.0" \]\]; then\s+"\$SCRIPT_DIR\/verify-v0\.14\.0-contract\.sh"\s+expected_schema_version=92/);
  for (const migration of ["V89__activity_availability.sql", "V90__participant_credential_provenance.sql", "V91__session_teams.sql", "V92__session_team_scope_integrity.sql"]) {
    assert.ok(contract.includes(migration), migration);
  }
  assert.match(gate, /primeira promoção V92 exige backup pré-upgrade V86/);
  assert.match(gate, /informe --attestation privado com aceite da versão/);
  assert.match(gate, /aceite operacional da versão não autoriza a release/);
  assert.match(gate, /CI não está verde/);
  assert.match(gate, /CI validou .*release aponta/);
  assert.match(gate, /histórico Flyway V92 divergente/);
  assert.match(gate, /identidade do frontend não confere/);
  const acceptance = JSON.parse(readFileSync(resolve(root, "docs/v0.14/RELEASE_ACCEPTANCE_TEMPLATE.json"), "utf8"));
  assert.equal(acceptance.version, "0.14.0");
  assert.equal(acceptance.decision, "NO-GO");
  assert.ok(acceptance.gates.every((entry: {status:string}) => entry.status === "PENDING"));
  const previous = JSON.parse(readFileSync(resolve(root, "docs/v0.13.7/RELEASE_ACCEPTANCE_TEMPLATE.json"), "utf8"));
  const ids = new Set<string>(acceptance.gates.map((entry: {id:string}) => entry.id));
  assert.equal(ids.size, acceptance.gates.length);
  for (const entry of previous.gates) assert.ok(ids.has(entry.id), entry.id);
  assert.equal(ids.size, previous.gates.length + 6);
  assert.ok(ids.has("v014_v86_v92_upgrade_binary_rollback_and_credential_invalidation"));
  assert.ok(ids.has("v014_encrypted_offsite_recovery_station_measured_rpo_rto"));
});
