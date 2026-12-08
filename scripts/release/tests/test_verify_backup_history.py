"""Exercise the history gate without Docker; real schema recovery is rehearsed separately."""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
import zlib

SCRIPT = Path(__file__).resolve().parents[1] / "verify-backup.sh"
V92 = [str(i) for i in range(1, 93) if i != 88]

FAKE_DOCKER = """#!/usr/bin/env python3
import os, sys
args = sys.argv[1:]
if args[0] in ("info", "run", "rm"):
    sys.exit(0)
command = " ".join(args)
if "pg_isready" in command or "pg_restore" in command:
    sys.exit(0)
if "string_agg(version" in command:
    print(os.environ["MOCK_HISTORY"])
elif "where not success" in command:
    print(os.environ.get("MOCK_INVALID_HISTORY", "0"))
elif "select version, checksum from flyway_schema_history" in command:
    print(os.environ["MOCK_CHECKSUMS"])
elif "to_regclass('public.classrooms')" in command:
    print("f")  # Explicit sentinel: only reached once history was accepted.
else:
    print("unexpected Docker call", args, file=sys.stderr)
    sys.exit(9)
"""


class VerifyBackupHistoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        fake = base / "docker"
        fake.write_text(FAKE_DOCKER)
        fake.chmod(0o755)
        self.dump = base / "synthetic.dump"
        self.dump.write_bytes(b"PGDMP synthetic")
        self.dump.with_suffix(".dump.sha256").write_text(
            hashlib.sha256(self.dump.read_bytes()).hexdigest() + "  synthetic.dump\n"
        )
        self.env = dict(os.environ, PATH=f"{base}:{os.environ['PATH']}", BACKUP_REQUIRE_CHECKSUM="1")

    def verify(self, history, head="92", invalid="0", corrupt=None):
        directory = SCRIPT.parents[2] / "backend/src/main/resources/db/migration"
        records = []
        for version in history:
            files = list(directory.glob(f"V{version}__*.sql"))
            crc = 0
            if len(files) == 1:
                with files[0].open(encoding="utf-8-sig", newline=None) as stream:
                    for line in stream:
                        crc = zlib.crc32(line.rstrip("\n").encode("utf-8"), crc)
            if crc >= 2**31:
                crc -= 2**32
            if version == corrupt:
                crc = 0 if crc != 0 else 1
            records.append(f"{version}|{crc}")
        return subprocess.run(
            [str(SCRIPT), str(self.dump)],
            env=dict(self.env, ARENA_SCHEMA_VERSION=head,
                     MOCK_HISTORY=",".join(history), MOCK_INVALID_HISTORY=invalid,
                     MOCK_CHECKSUMS="\n".join(records)),
            capture_output=True, text=True, timeout=30,
        )

    def test_registered_v92_gap_reaches_table_validation(self):
        result = self.verify(V92)
        self.assertIn("tabela obrigatória ausente após restore: classrooms", result.stderr)
        self.assertNotIn("histórico Flyway divergente", result.stderr)

    def test_historical_v86_remains_supported(self):
        result = self.verify([str(i) for i in range(1, 87)], head="86")
        self.assertIn("tabela obrigatória ausente após restore: classrooms", result.stderr)

    def test_missing_unexpected_or_duplicate_versions_fail(self):
        for history in [
            [v for v in V92 if v != "89"],
            sorted(V92 + ["88"], key=int),
            sorted([v for v in V92 if v != "89"] + ["90"], key=int),
            V92 + ["93"],
        ]:
            with self.subTest(history=history[-8:]):
                result = self.verify(history)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("histórico Flyway divergente", result.stderr)
                self.assertNotIn("tabela obrigatória ausente", result.stderr)

    def test_failed_or_non_numeric_history_fails(self):
        result = self.verify(V92, invalid="1")
        self.assertIn("histórico Flyway contém migrations inválidas", result.stderr)

    def test_same_history_versions_with_divergent_checksum_fail_closed(self):
        result = self.verify(V92, corrupt="90")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum Flyway divergente em V90", result.stderr)
        self.assertNotIn("tabela obrigatória ausente", result.stderr)

    def test_reserved_head_and_malformed_head_rejected(self):
        for head in ("88", "93", "92+0", "092", "0"):
            with self.subTest(head=head):
                result = self.verify(V92, head=head)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("versão Flyway esperada", result.stderr)
                self.assertNotIn("tabela obrigatória ausente", result.stderr)


if __name__ == "__main__":
    unittest.main()
