"""v0.13.0 (ADR-0081): media backup and verification. Synthetic objects only; no Docker."""
from __future__ import annotations

import hashlib
import pathlib
import subprocess
import tarfile
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[3]
SCRIPTS = ROOT / "scripts" / "release"


def put(media: pathlib.Path, data: bytes) -> str:
    sha = hashlib.sha256(data).hexdigest()
    target = media / "objects" / sha[:2] / sha[2:4] / sha
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return sha


def run(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([str(a) for a in args], capture_output=True, text=True)


class MediaBackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = pathlib.Path(self.tmp.name)
        self.media, self.out = base / "media", base / "backups"
        self.shas = [put(self.media, b"png-sintetico"), put(self.media, b"svg-sintetico")]

    def tearDown(self):
        self.tmp.cleanup()

    def backup(self) -> pathlib.Path:
        result = run(SCRIPTS / "backup-media.sh", "--media-dir", self.media, "--output-dir", self.out,
                     "--paired-dump", "ramuvi-db.dump")
        self.assertEqual(result.returncode, 0, result.stderr)
        return pathlib.Path(result.stdout.strip())

    def test_backup_writes_tar_manifest_and_checksum_and_verifies(self):
        archive = self.backup()
        manifest = archive.with_suffix(".manifest").read_text()
        self.assertIn("# paired-dump=ramuvi-db.dump", manifest)
        for sha in self.shas:
            self.assertIn(sha, manifest)
        self.assertTrue(pathlib.Path(str(archive) + ".sha256").exists())
        self.assertEqual(oct(self.out.stat().st_mode & 0o777), "0o700")
        verified = run(SCRIPTS / "verify-media-backup.sh", archive)
        self.assertEqual(verified.returncode, 0, verified.stderr)
        self.assertIn("MEDIA_BACKUP_OK objects=2", verified.stdout)

    def test_corrupted_volume_is_refused_at_backup_time(self):
        target = next((self.media / "objects").rglob(self.shas[0]))
        target.write_bytes(b"adulterado")
        result = run(SCRIPTS / "backup-media.sh", "--media-dir", self.media, "--output-dir", self.out)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("corrompido", result.stderr)
        self.assertEqual(list(self.out.glob("*.tar")), [])

    def test_tampered_or_incomplete_archive_fails_verification(self):
        archive = self.backup()
        archive.write_bytes(archive.read_bytes() + b"x")
        self.assertIn("checksum", run(SCRIPTS / "verify-media-backup.sh", archive).stderr)

        archive = self.backup()
        work = pathlib.Path(self.tmp.name) / "rebuild"
        with tarfile.open(archive) as tar:
            tar.extractall(work, filter="data")
        next(work.rglob(self.shas[1])).unlink()
        with tarfile.open(archive, "w", format=tarfile.GNU_FORMAT) as tar:
            tar.add(work / "objects", arcname="objects")
        checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
        pathlib.Path(str(archive) + ".sha256").write_text(f"{checksum}  {archive.name}\n")
        failed = run(SCRIPTS / "verify-media-backup.sh", archive)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("difere do manifesto", failed.stderr)

    def test_sidecar_for_another_archive_is_refused(self):
        archive = self.backup()
        unrelated = archive.parent / "another.tar"
        unrelated.write_bytes(b"unrelated")
        archive.write_bytes(b"corrupt selected archive")
        pathlib.Path(str(archive) + ".sha256").write_text(
            f"{hashlib.sha256(unrelated.read_bytes()).hexdigest()}  {unrelated.name}\n")
        result = run(SCRIPTS / "verify-media-backup.sh", archive)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum", result.stderr)

    def test_scripts_never_delete_and_inventory_is_report_only(self):
        for script in ("backup-media.sh", "verify-media-backup.sh", "media-inventory.sh"):
            source = (SCRIPTS / script).read_text()
            self.assertNotRegex(source, r"\brm\s+-[a-z]*f[a-z]*\s+[^\"]*objects|DELETE FROM|delete from content_assets", script)
        self.assertIn("Nenhum arquivo foi apagado", (SCRIPTS / "media-inventory.sh").read_text())


if __name__ == "__main__":
    unittest.main()
