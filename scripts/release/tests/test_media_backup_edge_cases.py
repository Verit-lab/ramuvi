"""v0.13.2: media backup verification edge cases (empty volume, dump cross-check, invalid inputs).

No real Docker: a fake `docker` on PATH answers `pg_restore --data-only --table=content_assets`
with a synthetic COPY block, exactly the input the verifier parses.
"""
from __future__ import annotations

import hashlib
import os
import pathlib
import stat
import subprocess
import tarfile
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parents[1]


def put(media: pathlib.Path, data: bytes) -> str:
    sha = hashlib.sha256(data).hexdigest()
    target = media / "objects" / sha[:2] / sha[2:4] / sha
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return sha


class MediaBackupEdgeCaseTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = pathlib.Path(self.tmp.name)
        self.media, self.out, self.bin = base / "media", base / "backups", base / "bin"
        self.media.mkdir()
        self.bin.mkdir()
        self.dump = base / "ramuvi-db.dump"
        self.dump.write_bytes(b"synthetic dump")
        self.rows = base / "rows"
        self.rows.write_text("")
        fake = self.bin / "docker"
        fake.write_text("#!/usr/bin/env bash\n"
                        "printf 'COPY public.content_assets (id, owner_ref, sha256, mime_type) FROM stdin;\\n'\n"
                        f"cat '{self.rows}'\n"
                        "printf '\\\\.\\n'\n")
        fake.chmod(fake.stat().st_mode | stat.S_IEXEC)

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, *args):
        env = dict(os.environ, PATH=f"{self.bin}:{os.environ['PATH']}")
        return subprocess.run([str(a) for a in args], capture_output=True, text=True, env=env)

    def backup(self) -> pathlib.Path:
        result = self.run_script(SCRIPTS / "backup-media.sh", "--media-dir", self.media, "--output-dir", self.out,
                                 "--paired-dump", self.dump)
        self.assertEqual(result.returncode, 0, result.stderr)
        return pathlib.Path(result.stdout.strip())

    def reference(self, *shas: str):
        self.rows.write_text("".join(f"00000000-0000-0000-0000-00000000000{i}\tteacher\t{sha}\timage/png\n"
                                     for i, sha in enumerate(shas)))

    def verify(self, archive, with_dump=True):
        args = [SCRIPTS / "verify-media-backup.sh", archive] + (["--dump", self.dump] if with_dump else [])
        return self.run_script(*args)

    def test_1_empty_volume_backup_is_valid(self):
        archive = self.backup()
        manifest = archive.with_suffix(".manifest").read_text()
        self.assertTrue(all(line.startswith("#") for line in manifest.splitlines()), manifest)
        for with_dump in (False, True):
            result = self.verify(archive, with_dump)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("MEDIA_BACKUP_OK objects=0 referenced=0", result.stdout)

    def test_2_backup_with_valid_objects_matches_the_dump(self):
        shas = [put(self.media, b"png"), put(self.media, b"svg")]
        self.reference(*shas)
        result = self.verify(self.backup())
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("MEDIA_BACKUP_OK objects=2 referenced=2", result.stdout)

    def test_3_empty_backup_with_rows_in_the_database_is_refused(self):
        self.reference(hashlib.sha256(b"missing").hexdigest())
        result = self.verify(self.backup())
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ausente(s) no backup de mídia", result.stderr)

    def test_4_missing_or_forged_manifest_is_refused(self):
        archive = self.backup()
        manifest = archive.with_suffix(".manifest")
        manifest.write_text("# not a ramuvi manifest\n")
        self.assertIn("manifesto inválido", self.verify(archive, False).stderr)
        manifest.write_text("# ramuvi-media-manifest v1\nlixo\n")
        self.assertIn("linha inválida", self.verify(archive, False).stderr)
        manifest.unlink()
        failed = self.verify(archive, False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("manifesto ausente", failed.stderr)

    def test_5_divergent_hash_is_refused(self):
        sha = put(self.media, b"original")
        archive = self.backup()
        work = pathlib.Path(self.tmp.name) / "rebuild"
        with tarfile.open(archive) as tar:
            tar.extractall(work, filter="data")
        next(work.rglob(sha)).write_bytes(b"tampered")
        with tarfile.open(archive, "w", format=tarfile.GNU_FORMAT) as tar:
            tar.add(work / "objects", arcname="objects")
        pathlib.Path(str(archive) + ".sha256").write_text(
            f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n")
        failed = self.verify(archive, False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("corrompido", failed.stderr)

    def test_6_invalid_archive_is_refused(self):
        archive = self.backup()
        archive.write_bytes(b"not a tar")
        pathlib.Path(str(archive) + ".sha256").write_text(
            f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n")
        failed = self.verify(archive, False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("não foi possível ler o .tar", failed.stderr)
        # A tar without objects/ is not an "empty backup".
        with tarfile.open(archive, "w", format=tarfile.GNU_FORMAT) as tar:
            info = tarfile.TarInfo("other.txt")
            tar.addfile(info)
        pathlib.Path(str(archive) + ".sha256").write_text(
            f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n")
        self.assertIn("entrada de mídia não canônica", self.verify(archive, False).stderr)

    def test_7_rejects_nonregular_entries_even_with_valid_artifact_checksum(self):
        archive = self.backup()
        for entry in ("symlink", "hardlink", "fifo", "outside"):
            with self.subTest(entry=entry):
                with tarfile.open(archive, "w", format=tarfile.GNU_FORMAT) as tar:
                    root = tarfile.TarInfo("objects")
                    root.type = tarfile.DIRTYPE
                    tar.addfile(root)
                    bad = tarfile.TarInfo("objects/bad" if entry != "outside" else "unrelated")
                    bad.type = {"symlink": tarfile.SYMTYPE, "hardlink": tarfile.LNKTYPE,
                                "fifo": tarfile.FIFOTYPE, "outside": tarfile.REGTYPE}[entry]
                    bad.linkname = "objects"
                    tar.addfile(bad)
                pathlib.Path(str(archive) + ".sha256").write_text(
                    f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n")
                result = self.verify(archive, False)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("entrada de mídia não canônica", result.stderr)



if __name__ == "__main__":
    unittest.main()
