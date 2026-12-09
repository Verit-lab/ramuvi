"""CI artifact identity must fail closed on a foreign SHA or damaged JAR."""
import hashlib
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = ROOT / "scripts/ci/verified-backend.sh"


class VerifiedBackendArtifactTests(unittest.TestCase):
    def test_revision_checksum_and_manifest_contract(self):
        sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        with tempfile.TemporaryDirectory() as path:
            folder = Path(path)
            jar = folder / "app.jar"
            jar.write_bytes(b"synthetic-only")
            revision = folder / "revision"
            revision.write_text(sha + "\n")
            manifest = folder / "SHA256SUMS"
            digest = hashlib.sha256(jar.read_bytes()).hexdigest()
            manifest.write_text(digest + "  app.jar\n")

            def verify():
                return subprocess.run(["bash", str(SCRIPT), "verify", path], capture_output=True).returncode

            self.assertEqual(verify(), 0)
            revision.write_text("0" * 40 + "\n")
            self.assertNotEqual(verify(), 0)
            revision.write_text(sha + "\n")
            jar.write_bytes(b"corrupted")
            self.assertNotEqual(verify(), 0)
            jar.write_bytes(b"synthetic-only")
            manifest.write_text(digest + "  ../app.jar\n")
            self.assertNotEqual(verify(), 0)
