"""Artifact binding tests; no Docker or real backup access."""
import hashlib
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "verify-artifact-checksum.py"


class ArtifactChecksumTests(unittest.TestCase):
    def test_exact_name_and_content(self):
        with tempfile.TemporaryDirectory() as tmp:
            artifact = pathlib.Path(tmp) / "fixture with spaces.dump"
            artifact.write_bytes(b"synthetic")
            sidecar = pathlib.Path(str(artifact) + ".sha256")
            good = f"{hashlib.sha256(artifact.read_bytes()).hexdigest()}  {artifact.name}\n"
            for record, expected in [(good, 0), (good.replace("  ", " *", 1), 0),
                                     (good + good, 1), (good.replace(artifact.name, "./" + artifact.name), 1),
                                     (good.replace(artifact.name, "other.dump"), 1),
                                     ("0" * 64 + "  " + artifact.name + "\n", 1)]:
                with self.subTest(record=record):
                    sidecar.write_text(record)
                    result = subprocess.run([sys.executable, SCRIPT, artifact], capture_output=True)
                    self.assertEqual(result.returncode, expected, result.stderr)

    def test_rejects_symlinks_and_nonregular_sidecar(self):
        with tempfile.TemporaryDirectory() as tmp:
            artifact = pathlib.Path(tmp) / "fixture.dump"
            artifact.write_bytes(b"synthetic")
            sidecar = pathlib.Path(str(artifact) + ".sha256")
            other = pathlib.Path(tmp) / "other.sha256"
            other.write_text(f"{hashlib.sha256(artifact.read_bytes()).hexdigest()}  {artifact.name}\n")
            sidecar.symlink_to(other)
            result = subprocess.run([sys.executable, SCRIPT, artifact], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            sidecar.unlink()
            sidecar.mkdir()
            result = subprocess.run([sys.executable, SCRIPT, artifact], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
