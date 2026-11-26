"""v0.13.1 I9: read-only media volume occupancy signal. Local temp dirs only; no Docker."""
from __future__ import annotations

import pathlib
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "media-capacity.sh"


def run(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([str(SCRIPT), *map(str, args)], capture_output=True, text=True)


class MediaCapacityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.media = pathlib.Path(self.tmp.name)
        target = self.media / "objects" / "ab" / "cd" / ("ab" + "c" * 62)
        target.parent.mkdir(parents=True)
        target.write_bytes(b"x" * 4096)
        self.files = sorted(p for p in self.media.rglob("*"))

    def tearDown(self):
        self.tmp.cleanup()

    def test_ok_reports_objects_and_never_touches_files(self):
        result = run("--media-dir", self.media, "--warn-pct", "100", "--crit-pct", "100", "--min-free-bytes", "0")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertRegex(result.stdout, r"^MEDIA_CAPACITY status=OK used_pct=\d+ free_bytes=\d+ media_bytes=\d+ objects=1\n$")
        self.assertEqual(sorted(p for p in self.media.rglob("*")), self.files)

    def test_warn_and_crit_thresholds_use_distinct_exit_codes(self):
        warn = run("--media-dir", self.media, "--warn-pct", "0", "--crit-pct", "100", "--min-free-bytes", "0")
        self.assertEqual(warn.returncode, 1, warn.stdout + warn.stderr)
        self.assertIn("status=WARN", warn.stdout)
        crit = run("--media-dir", self.media, "--min-free-bytes", str(10 ** 18))
        self.assertEqual(crit.returncode, 2, crit.stdout + crit.stderr)
        self.assertIn("status=CRIT", crit.stdout)
        self.assertIn("Nada foi apagado", crit.stderr)

    def test_invalid_input_fails_closed(self):
        self.assertEqual(run("--media-dir", self.media / "missing").returncode, 3)
        self.assertEqual(run("--media-dir", self.media, "--warn-pct", "abc").returncode, 3)
        self.assertEqual(run("--media-dir", self.media, "--warn-pct", "95", "--crit-pct", "90").returncode, 3)


if __name__ == "__main__":
    unittest.main()
