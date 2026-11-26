"""v0.13.2: verify-backup.sh must wait for the FINAL PostgreSQL server, not the temporary one.

The official image runs a temporary server on the Unix socket only (init scripts, database
creation), stops it and starts the final server, which also listens on TCP. The fake Docker
below reproduces that sequence: socket checks succeed at once (temporary server), TCP checks
succeed only after a few attempts (final server). pg_restore records the server it reached.
"""
from __future__ import annotations

import hashlib
import os
import pathlib
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "verify-backup.sh"

FAKE_DOCKER = r"""#!/usr/bin/env python3
import os, sys, pathlib
a = sys.argv[1:]
state = pathlib.Path(os.environ["MOCK_STATE"])
log = pathlib.Path(os.environ["MOCK_LOG"])
def note(text):
    with log.open("a") as f: f.write(text + "\n")
if a[:1] in (["info"], ["rm"]): sys.exit(0)
if a[:1] == ["run"]:
    note("run " + " ".join(x for x in a if x.startswith("PGPASSWORD=")).split("=")[0])
    state.write_text("0"); sys.exit(0)
if a[:1] == ["exec"]:
    command = " ".join(a)
    if "sh -c" in command and "pg_isready" in command:
        attempts = int(state.read_text()) + 1
        state.write_text(str(attempts))
        if "--host" not in command:
            note("ready via socket (temporary server)"); sys.exit(0)
        if attempts >= 3:
            note("ready via tcp (final server)"); state.write_text("final"); sys.exit(0)
        sys.exit(1)
    if "pg_restore" in command:
        reached = "final" if state.read_text() == "final" else "temporary-shutting-down"
        note("pg_restore reached " + reached)
        sys.exit(0 if reached == "final" and "--list" in command else 1)
print("unexpected", a, file=sys.stderr); sys.exit(4)
"""


class VerifyBackupReadinessTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = pathlib.Path(self.tmp.name)
        (base / "bin").mkdir()
        fake = base / "bin" / "docker"
        fake.write_text(FAKE_DOCKER)
        fake.chmod(0o755)
        self.dump = base / "synthetic.dump"
        self.dump.write_bytes(b"PGDMP synthetic")
        (base / "synthetic.dump.sha256").write_text(f"{hashlib.sha256(b'PGDMP synthetic').hexdigest()}  synthetic.dump\n")
        self.log = base / "log"
        self.env = dict(os.environ, PATH=f"{base / 'bin'}:{os.environ['PATH']}",
                        MOCK_STATE=str(base / "state"), MOCK_LOG=str(self.log))

    def tearDown(self):
        self.tmp.cleanup()

    def test_restore_only_reaches_the_final_server(self):
        subprocess.run([str(SCRIPT), str(self.dump)], capture_output=True, text=True, env=self.env, timeout=60)
        log = self.log.read_text()
        self.assertNotIn("ready via socket", log)
        self.assertIn("ready via tcp (final server)", log)
        self.assertIn("pg_restore reached final", log)
        self.assertNotIn("pg_restore reached temporary", log)
        # TCP inside the container authenticates with the throwaway password, never a real one.
        self.assertIn("run PGPASSWORD", log)

    def test_timeouts_and_integrity_gates_are_kept(self):
        source = SCRIPT.read_text()
        self.assertIn("for _ in {1..30}", source)
        self.assertIn("não ficou pronto em 30 segundos", source)
        self.assertIn("--exit-on-error", source)
        self.assertIn("BACKUP_REQUIRE_CHECKSUM", source)
        self.assertIn("--network none", source)


if __name__ == "__main__":
    unittest.main()
