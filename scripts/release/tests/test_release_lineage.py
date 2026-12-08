"""ADR-0079: historical contracts accept a foreign artifact version only for the registered heir."""
import os
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RELEASE = ROOT / "scripts/release"


def run(script, heir=None):
    env = {k: v for k, v in os.environ.items() if k != "RAMUVI_CONTRACT_HEIR"}
    if heir is not None:
        env["RAMUVI_CONTRACT_HEIR"] = heir
    return subprocess.run([str(RELEASE / script)], cwd=ROOT, env=env, capture_output=True, text=True)


def inherited_ok(version, heir):
    script = f'source "{RELEASE}/release-lineage.sh"; ramuvi_inherited_version_ok "{version}"'
    env = {k: v for k, v in os.environ.items() if k != "RAMUVI_CONTRACT_HEIR"}
    if heir is not None:
        env["RAMUVI_CONTRACT_HEIR"] = heir
    return subprocess.run(["bash", "-c", script], env=env).returncode == 0


class ReleaseLineageTests(unittest.TestCase):
    def test_only_the_exact_registered_heir_is_accepted(self):
        self.assertTrue(inherited_ok("0.12.7", "0.12.7"))
        self.assertFalse(inherited_ok("0.12.7", None), "no heir context")
        self.assertFalse(inherited_ok("0.12.6", "0.12.7"), "artifact must equal the heir")
        self.assertFalse(inherited_ok("0.12.8", "0.12.8"), "unregistered version")
        self.assertFalse(inherited_ok("0.12.7", "0.12.8"), "heir mismatch")
        self.assertTrue(inherited_ok("0.13.0", "0.13.0"))
        self.assertFalse(inherited_ok("0.13.0", "0.12.7"), "heir mismatch")
        # v0.13.1 shares schema head V76 with v0.13.0 and is registered by version.
        self.assertTrue(inherited_ok("0.13.1", "0.13.1"))
        self.assertFalse(inherited_ok("0.13.1", "0.13.0"), "heir mismatch")
        self.assertTrue(inherited_ok("0.13.2", "0.13.2"))
        self.assertTrue(inherited_ok("0.13.3", "0.13.3"))
        self.assertTrue(inherited_ok("0.13.4", "0.13.4"))
        self.assertTrue(inherited_ok("0.13.5", "0.13.5"))
        self.assertTrue(inherited_ok("0.13.6", "0.13.6"))
        self.assertTrue(inherited_ok("0.13.7", "0.13.7"))
        self.assertFalse(inherited_ok("0.13.8", "0.13.8"), "unregistered version")
        self.assertTrue(inherited_ok("0.14.0", "0.14.0"))
        self.assertFalse(inherited_ok("0.14.0", "0.13.7"))

    def test_historical_pins_still_fail_closed_without_the_heir(self):
        result = run("verify-v0.10-contract.sh")
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn("artefatos incompatíveis", result.stderr)
        self.assertNotEqual(run("verify-v0.10-contract.sh", heir="0.13.8").returncode, 0)

    def test_head_contract_runs_the_full_chain_and_passes(self):
        result = run("verify-v0.14.0-contract.sh")
        self.assertNotEqual(run("verify-v0.13.7-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.13.7-contract.sh", heir="0.14.0").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.6-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.13.6-contract.sh", heir="0.14.0").returncode, 0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Contrato v0.14.0", result.stdout)

    def test_previous_head_fails_closed_alone_and_passes_only_for_its_heir(self):
        self.assertNotEqual(run("verify-v0.13.5-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.13.5-contract.sh", heir="0.14.0").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.5-contract.sh", heir="0.13.5").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.2-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.13.2-contract.sh", heir="0.14.0").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.2-contract.sh", heir="0.13.2").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.3-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.13.3-contract.sh", heir="0.14.0").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.3-contract.sh", heir="0.13.3").returncode, 0)
        alone = run("verify-v0.13.0-contract.sh")
        self.assertNotEqual(alone.returncode, 0, alone.stdout)
        self.assertNotEqual(run("verify-v0.13.1-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.13.1-contract.sh", heir="0.14.0").returncode, 0)
        self.assertNotEqual(run("verify-v0.13.0-contract.sh", heir="0.13.1").returncode, 0)
        self.assertEqual(run("verify-v0.13.0-contract.sh", heir="0.14.0").returncode, 0)
        # The older head still accepts only an exact registered heir equal to the artifacts.
        self.assertNotEqual(run("verify-v0.12.7-contract.sh").returncode, 0)
        self.assertEqual(run("verify-v0.12.7-contract.sh", heir="0.14.0").returncode, 0)
        self.assertNotEqual(run("verify-v0.12.7-contract.sh", heir="0.13.0").returncode, 0)

    def test_heads_sharing_a_schema_are_told_apart_by_version(self):
        script = f'source "{RELEASE}/release-lineage.sh"; ramuvi_heir_entry 0.13.0; ramuvi_heir_entry 0.13.1; ramuvi_heir_entry 0.13.2; ramuvi_heir_entry 0.13.3; ramuvi_heir_entry 0.13.4; ramuvi_heir_entry 0.13.5; ramuvi_heir_entry 0.13.6; ramuvi_heir_entry 0.13.7'
        entries = subprocess.run(["bash", "-c", script], capture_output=True, text=True).stdout.split()
        self.assertEqual([e.split("|")[1] for e in entries], ["76", "76", "76", "76", "83", "84", "86", "86"])
        self.assertEqual([e.split("|")[2] for e in entries], ["verify-v0.13.0-contract.sh", "verify-v0.13.1-contract.sh", "verify-v0.13.2-contract.sh", "verify-v0.13.3-contract.sh", "verify-v0.13.4-contract.sh", "verify-v0.13.5-contract.sh", "verify-v0.13.6-contract.sh", "verify-v0.13.7-contract.sh"])
        gate = (RELEASE / "release-gate.sh").read_text(encoding="utf-8")
        self.assertIn('0.13.2) "$SCRIPT_DIR/verify-v0.13.2-contract.sh" ;;', gate)
        self.assertIn('0.13.1) "$SCRIPT_DIR/verify-v0.13.1-contract.sh"', gate)

    def test_expiry_exception_is_scoped_to_registered_heir_and_exact_scheduler(self):
        import shutil
        import tempfile
        source = ROOT / "backend/src/main/java/br/com/arenadev/session"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "session"
            shutil.copytree(source, path)
            def check(heir, version):
                env = {k: v for k, v in os.environ.items() if k != "RAMUVI_CONTRACT_HEIR"}
                if heir is not None:
                    env["RAMUVI_CONTRACT_HEIR"] = heir
                return subprocess.run(
                    ["bash", "-c", 'source "$1"; ramuvi_session_schedule_ok "$2" "$3"',
                     "test", str(RELEASE / "release-lineage.sh"), str(path), version],
                    env=env, capture_output=True, text=True).returncode == 0
            self.assertTrue(check("0.13.4", "0.13.4"))
            self.assertTrue(check("0.13.6", "0.13.6"))
            self.assertTrue(check("0.13.7", "0.13.7"))
            self.assertTrue(check("0.14.0", "0.14.0"))
            self.assertFalse(check("0.13.5", "0.13.5"))
            self.assertFalse(check(None, "0.13.4"))
            self.assertFalse(check("0.13.3", "0.13.3"))
            self.assertFalse(check("0.13.4", "0.13.3"))
            extra = path / "OtherJob.java"
            extra.write_text("@Scheduled(fixedDelay = 1000)\n")
            self.assertFalse(check("0.13.4", "0.13.4"))
            extra.unlink()
            service = path / "SessionService.java"
            original = service.read_text()
            service.write_text(original.replace("Duration.ofHours(4)", "Duration.ofHours(48)"))
            self.assertFalse(check("0.13.4", "0.13.4"))
            service.write_text(original)
            (path / "LiveSessionExpirySweep.java").unlink()
            self.assertFalse(check("0.13.4", "0.13.4"))
            self.assertTrue(check(None, "0.12.2"))

    def test_additive_migration_check_flags_destructive_sql_but_not_comments(self):
        import tempfile
        contract = (RELEASE / "verify-v0.12.7-contract.sh").read_text(encoding="utf-8")
        start = contract.index("ramuvi_sql_has_destructive_statement() {")
        function = contract[start:contract.index("\n}\n", start) + 3]
        cases = {
            "-- DROP TABLE spring_session;\ncreate table x (id int);\n": False,
            "alter table t add column c int;\n": False,
            "create table t (updated_at timestamptz);\n": False,
            "  DROP TABLE t;\n": True,
            "delete from t;\n": True,
            "update t set c = 1;\n": True,
            "alter table t drop column c;\n": True,
            "alter table t\n    DROP CONSTRAINT ck;\n": True,
            "create table a (id int); DELETE FROM x;\n": True,
            "alter table t drop\n  column c;\n": True,
            "alter table t rename column a to b;\n": True,
            "alter table t alter column c type bigint;\n": True,
            "alter table t add column c int not null default 0;\n": False,
        }
        for sql, destructive in cases.items():
            with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False) as handle:
                handle.write(sql)
            result = subprocess.run(["bash", "-c", function + f'\nramuvi_sql_has_destructive_statement "{handle.name}"'])
            os.unlink(handle.name)
            self.assertEqual(result.returncode == 0, destructive, sql)

    def test_candidate_rejects_changed_duplicate_and_future_migrations(self):
        import shutil
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
            extra = ["scripts/release/verify-v0.14.0-contract.sh", "docs/v0.14/RELEASE_ACCEPTANCE_TEMPLATE.json"]
            for name in set(tracked + extra) - {""}:
                source = ROOT / name
                if source.is_file():
                    dest = root / name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(source, dest)
            subprocess.run(["git", "init", "-q"], cwd=root, check=True)
            subprocess.run(["git", "add", "."], cwd=root, check=True)
            contract = root / "scripts/release/verify-v0.14.0-contract.sh"
            migrations = root / "backend/src/main/resources/db/migration"
            original = migrations / "V87__expand_classroom_symbols.sql"
            sql = original.read_text()
            def verify():
                return subprocess.run([str(contract)], cwd=root, capture_output=True, text=True)
            baseline = verify()
            self.assertEqual(baseline.returncode, 0, baseline.stderr)
            original.write_text(sql + "\ndelete from classrooms;\n")
            self.assertNotEqual(verify().returncode, 0)
            original.write_text(sql)
            duplicate = migrations / "V87__duplicate.sql"
            duplicate.write_text("select 1;\n")
            self.assertNotEqual(verify().returncode, 0)
            duplicate.unlink()
            (migrations / "V88__unexpected.sql").write_text("select 1;\n")
            self.assertNotEqual(verify().returncode, 0)
            (migrations / "V88__unexpected.sql").unlink()
            for name in ("V89__activity_availability.sql", "V90__participant_credential_provenance.sql", "V91__session_teams.sql", "V92__session_team_scope_integrity.sql"):
                migration = migrations / name
                original_sql = migration.read_text()
                migration.write_text(original_sql + "\nupdate students set active=false;\n")
                self.assertNotEqual(verify().returncode, 0)
                migration.write_text(original_sql)
                migration.unlink()
                self.assertNotEqual(verify().returncode, 0)
                migration.write_text(original_sql)
            (migrations / "V93__unexpected.sql").write_text("select 1;\n")
            self.assertNotEqual(verify().returncode, 0)

    def test_every_registered_heir_has_an_executable_contract(self):
        script = f'source "{RELEASE}/release-lineage.sh"; printf "%s\\n" "${{RAMUVI_RELEASE_HEIRS[@]}}"'
        entries = subprocess.run(["bash", "-c", script], capture_output=True, text=True).stdout.split()
        self.assertTrue(entries)
        for entry in entries:
            version, head, contract = entry.split("|")
            self.assertRegex(version, r"^\d+\.\d+\.\d+$")
            self.assertTrue(head.isdigit())
            self.assertTrue(os.access(RELEASE / contract, os.X_OK), contract)


if __name__ == "__main__":
    unittest.main()
