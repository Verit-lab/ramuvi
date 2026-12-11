"""Contract tests for backup safety. Fake age/rclone DO NOT test encryption strength."""
from __future__ import annotations

import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[3]
SCRIPTS = ROOT / "scripts" / "release"

FAKE_DOCKER = r"""#!/usr/bin/env python3
import os, sys
a=sys.argv[1:]
with open(os.environ["MOCK_CALL_LOG"],"a") as f: f.write("docker "+ " ".join(a)[:100] +"\n")
if a[:2]==["compose","version"] or a[:1]==["info"]: exit(0)
if a[:2]==["compose","ps"]: print("isolated-pg-id"); exit(0)
if a[:4]==["compose","exec","-T","postgres"]:
 sub=a[4:]
 if sub[:1]==["sh"]:
  print("db_test" if "POSTGRES_DB" in " ".join(sub) else "teacher")
  exit(0)
 if sub[:1]==["pg_dump"]:
  sys.stdout.buffer.write(b"PGDMP\\x00mock-fixture-no-personal-data")
  sys.stdout.buffer.flush()
  if os.environ.get("MOCK_PGDUMP_FAIL")=="1":exit(12)
  exit(0)
 if sub[:2]==["pg_restore","--list"]:
  data=sys.stdin.buffer.read()
  if data.startswith(b"PGDMP"):exit(0)
  exit(9)
print("unexpected fake Docker invocation",a,file=sys.stderr)
exit(4)
"""

FAKE_AGE = r"""#!/usr/bin/env python3
import os, sys, pathlib, signal
args=sys.argv[1:]
if args[:1]==["--decrypt"]:
 if len(args) not in (4,6) or args[1]!="--identity":exit(3)
 source=pathlib.Path(args[-1])
 data=source.read_bytes()
 if not data.startswith(b"AGE-FAKE-TEST-ONLY:"):exit(27)
 plaintext=data.removeprefix(b"AGE-FAKE-TEST-ONLY:")
 with open(os.environ["MOCK_CALL_LOG"],"a") as f:
  f.write("age decrypt "+("file" if len(args)==6 else "stream")+" "+source.name+"\n")
 if len(args)==6 and args[3]=="--output":
  pathlib.Path(args[4]).write_bytes(plaintext)
 elif len(args)==4:
  sys.stdout.buffer.write(plaintext)
  sys.stdout.buffer.flush()
 else:exit(3)
 if source.name.endswith(".tar.age") and os.environ.get("MOCK_MEDIA_DECRYPT_FAIL")=="1":exit(28)
 exit(0)
if args[:1]!=["--recipient"] or len(args)!=4 or args[2]!="--output":exit(3)
output=pathlib.Path(args[3])
data=sys.stdin.buffer.read()
output.write_bytes(b"AGE-FAKE-TEST-ONLY:"+data)
if os.environ.get("MOCK_AGE_FAIL")=="1":exit(23)
if output.name.endswith(".tar.age.partial"):
 if os.environ.get("MOCK_MEDIA_AGE_FAIL")=="1":exit(24)
 if os.environ.get("MOCK_MEDIA_AGE_TERM")=="1":
  os.kill(os.getppid(), signal.SIGTERM)
  exit(25)
"""

FAKE_TAR = r"""#!/usr/bin/env python3
import os, sys, subprocess
args = sys.argv[1:]
result = subprocess.run([os.environ["REAL_TAR"], *args])
if result.returncode: exit(result.returncode)
if args[-3:] == ["-cf", "-", "objects"] and os.environ.get("MOCK_MEDIA_VERIFY_FAIL") == "1":
 sys.stdout.buffer.write(b"invalid trailing data")
 sys.stdout.buffer.flush()
"""


FAKE_RCLONE = r"""#!/usr/bin/env python3
import os, sys, pathlib, shutil, hashlib
args=sys.argv[1:]
remote=pathlib.Path(os.environ["MOCK_REMOTE_DIR"])
if args[0]=="copyto":
 if os.environ.get("MOCK_RCLONE_FAIL")=="copy":exit(8)
 source=pathlib.Path(args[1])
 if os.environ.get("MOCK_RCLONE_FAIL")=="marker-copy" and source.name.endswith(".recovery.json"):exit(8)
 target=remote / args[2].split(":",1)[1].lstrip("/")
 target.parent.mkdir(parents=True,exist_ok=True)
 shutil.copyfile(source,target)
 exit(0)
if args[0]=="check":
 if os.environ.get("MOCK_RCLONE_FAIL")=="check":exit(9)
 manifest=pathlib.Path(args[args.index("--files-from")+1])
 if os.environ.get("MOCK_RCLONE_FAIL")=="media-check" and "ramuvi-media-" in manifest.read_text():exit(9)
 if os.environ.get("MOCK_RCLONE_FAIL")=="marker-check" and ".recovery.json" in manifest.read_text():exit(9)
 local=pathlib.Path(args[-2])
 root=remote / args[-1].split(":",1)[1].lstrip("/")
 for name in manifest.read_text().splitlines():
  local_file=local/name; remote_file=root/name
  if not remote_file.exists() or hashlib.sha256(local_file.read_bytes()).digest()!=hashlib.sha256(remote_file.read_bytes()).digest():exit(10)
 exit(0)
exit(11)
"""


class BackupSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ramuvi-recovery-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        real_tar = shutil.which("tar")
        self.assertIsNotNone(real_tar)
        for name, content in (("docker", FAKE_DOCKER), ("age", FAKE_AGE), ("rclone", FAKE_RCLONE),
                              ("tar", FAKE_TAR)):
            path = self.bin / name
            path.write_text(content)
            path.chmod(0o755)
        self.backups = self.root / "backups"
        self.remote = self.root / "remote"
        self.log = self.root / "calls.log"
        self.env = {
            **os.environ,
            "PATH": str(self.bin) + os.pathsep + os.environ["PATH"],
            "BACKUP_DIR": str(self.backups),
            "MOCK_CALL_LOG": str(self.log),
            "MOCK_REMOTE_DIR": str(self.remote),
            "REAL_TAR": real_tar,
            "BACKUP_KEEP": "0",
            "BACKUP_REQUIRE_ENCRYPTION": "0",
            # v0.13.0: synthetic media volume (production reads the backend's volume).
            "BACKUP_MEDIA_DIR": str(self.root / "media"),
        }
        media_object = b"midia-sintetica"
        digest = hashlib.sha256(media_object).hexdigest()
        target = self.root / "media" / "objects" / digest[:2] / digest[2:4] / digest
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(media_object)
        for key in ("MOCK_PGDUMP_FAIL", "MOCK_AGE_FAIL", "MOCK_MEDIA_AGE_FAIL", "MOCK_MEDIA_AGE_TERM", "MOCK_MEDIA_VERIFY_FAIL", "MOCK_MEDIA_DECRYPT_FAIL", "MOCK_RCLONE_FAIL",
                    "BACKUP_AGE_RECIPIENT", "BACKUP_OFFSITE_REMOTE",
                    "BACKUP_ALLOW_UNVERIFIED", "BACKUP_REQUIRE_CHECKSUM",
                    "BACKUP_KEEP_LOCAL", "BACKUP_AGE_IDENTITY", "BACKUP_MEDIA_STREAM_MAX_BYTES"):
            self.env.pop(key, None)

    def run_script(self, name, *args, env=None):
        return subprocess.run(
            ["bash", str(SCRIPTS / name), *map(str, args)],
            cwd=ROOT, env=env or self.env, capture_output=True, text=True,
            timeout=30,
        )

    def archives(self):
        return list(self.backups.glob("ramuvi-*.dump*")) if self.backups.exists() else []

    def test_requires_encryption_when_strict_and_creates_nothing(self):
        env = {**self.env, "BACKUP_REQUIRE_ENCRYPTION": "1"}
        result = self.run_script("backup-postgres.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("BACKUP_AGE_RECIPIENT", result.stderr)
        self.assertFalse(self.archives())

    def test_plaintext_legacy_backup_requires_no_strict_flag_and_is_verified(self):
        result = self.run_script("backup-postgres.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        archive = pathlib.Path(result.stdout.strip())
        self.assertTrue(archive.name.startswith("ramuvi-db_test-"))
        self.assertEqual(archive.suffix, ".dump")
        self.assertTrue(archive.read_bytes().startswith(b"PGDMP"))
        self.assertEqual(archive.stat().st_mode & 0o777, 0o600)
        self.assertTrue(archive.with_suffix(".dump.sha256").exists())
        self.assertNotIn(b"AGE-FAKE", archive.read_bytes())

    def test_encrypted_stream_never_creates_plaintext_file(self):
        env = {**self.env, "BACKUP_REQUIRE_ENCRYPTION": "1",
               "BACKUP_AGE_RECIPIENT": "age1publiconly"}
        result = self.run_script("backup-postgres.sh", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        archive = pathlib.Path(result.stdout.strip())
        self.assertEqual(archive.suffix, ".age")
        self.assertTrue(archive.read_bytes().startswith(b"AGE-FAKE-TEST-ONLY"))
        self.assertEqual(sorted(x.name for x in self.archives()),
                         sorted([archive.name, archive.name + ".sha256"]))
        expected = hashlib.sha256(archive.read_bytes()).hexdigest()
        self.assertIn(expected, pathlib.Path(str(archive) + ".sha256").read_text())
        self.assertEqual(archive.stat().st_mode & 0o777, 0o600)

    def test_failed_encryption_never_publishes_partial_archive(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "MOCK_AGE_FAIL": "1"}
        result = self.run_script("backup-postgres.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.archives(), [])

    def test_failed_dump_pipe_is_detected_even_when_encryptor_exits_zero(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "MOCK_PGDUMP_FAIL": "1"}
        result = self.run_script("backup-postgres.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.archives(), [])

    def test_restore_refuses_missing_or_corrupt_checksum_before_using_docker(self):
        self.backups.mkdir()
        path = self.backups / "synthetic.dump"
        path.write_bytes(b"PGDMP synthetic")
        missing = self.run_script("restore-postgres.sh", path, "--confirm-replace")
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn("checksum SHA-256 ausente", missing.stderr)
        path.with_suffix(".dump.sha256").write_text("0" * 64 + "  synthetic.dump\n")
        corrupt = self.run_script("restore-postgres.sh", path, "--confirm-replace")
        self.assertNotEqual(corrupt.returncode, 0)
        self.assertIn("checksum SHA-256 inválido", corrupt.stderr)
        self.assertFalse(self.log.exists(), "Restore invoked docker before integrity gate")

    def test_unrelated_valid_checksum_cannot_authorize_selected_dump(self):
        self.backups.mkdir()
        selected = self.backups / "selected.dump"
        selected.write_bytes(b"PGDMP corrupted")
        unrelated = self.backups / "unrelated.dump"
        unrelated.write_bytes(b"PGDMP unrelated")
        record = hashlib.sha256(unrelated.read_bytes()).hexdigest() + "  " + unrelated.name + "\n"
        pathlib.Path(str(selected) + ".sha256").write_text(record)
        restore = self.run_script("restore-postgres.sh", selected, "--confirm-replace")
        self.assertNotEqual(restore.returncode, 0)
        self.assertIn("checksum SHA-256 inválido", restore.stderr)
        self.assertFalse(self.log.exists(), "restore must stop before Docker")
        verify = self.run_script("verify-backup.sh", selected, env={**self.env, "BACKUP_REQUIRE_CHECKSUM": "1"})
        self.assertNotEqual(verify.returncode, 0)
        self.assertIn("checksum SHA-256 inválido", verify.stderr)
        self.assertNotIn("docker run", self.log.read_text())

    def test_encrypted_restore_preflight_preserves_strict_checksum(self):
        # Fake Docker deliberately stops at isolated verifier startup. Never
        # permit the destructive restore phase, even in a synthetic fixture.
        self.backups.mkdir()
        path = self.backups / "synthetic.dump.age"
        path.write_bytes(b"AGE-FAKE-TEST-ONLY:PGDMP synthetic")
        pathlib.Path(str(path) + ".sha256").write_text(
            hashlib.sha256(path.read_bytes()).hexdigest() + "  " + path.name + "\n")
        identity = self.root / "synthetic-identity"
        identity.write_text("fixture-only")
        result = self.run_script("restore-postgres.sh", path, "--confirm-replace",
                                 env={**self.env, "BACKUP_AGE_IDENTITY": str(identity),
                                      "BACKUP_REQUIRE_CHECKSUM": "1", "LC_ALL": "C"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("restore.dump: OK", result.stdout)
        self.assertNotIn("checksum SHA-256 obrigatório ausente", result.stderr)
        calls = self.log.read_text()
        self.assertIn("docker run", calls)
        self.assertNotIn("docker compose stop", calls)
        self.assertNotIn("docker compose exec", calls)

    def test_verify_script_can_require_checksum_before_starting_container(self):
        self.backups.mkdir()
        path = self.backups / "synthetic.dump"
        path.write_bytes(b"PGDMP synthetic")
        result = self.run_script("verify-backup.sh", path,
                                 env={**self.env, "BACKUP_REQUIRE_CHECKSUM": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum SHA-256 obrigatório ausente", result.stderr)
        self.assertNotIn("docker run", self.log.read_text())

    def test_periodic_rehearsal_refuses_missing_jar_without_docker(self):
        result = self.run_script("run-periodic-recovery.sh")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("RAMUVI_RECOVERY_TEST_JAR", result.stderr)
        self.assertFalse(self.log.exists())

    def test_offsite_rejects_missing_destination_before_backup(self):
        result = self.run_script("backup-offsite.sh",
                                 env={**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("BACKUP_OFFSITE_REMOTE", result.stderr)
        self.assertFalse(self.archives())

    def test_offsite_default_does_not_rotate_existing_points(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production"}
        for _ in range(15):
            result = self.run_script("backup-offsite.sh", env=env)
            self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(list(self.backups.glob("*.recovery.json"))), 15)
        self.assertEqual(len(list(self.backups.glob("*.dump.age"))), 15)
        self.assertEqual(len(list(self.backups.glob("*.tar.age"))), 15)

    def test_offsite_rejects_ambiguous_retention_before_backup(self):
        for value in ("08", "99999999999999999999999", "-1"):
            with self.subTest(value=value):
                result = self.run_script("backup-offsite.sh", env={
                    **self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
                    "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production",
                    "BACKUP_KEEP_LOCAL": value,
                })
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("BACKUP_KEEP_LOCAL", result.stderr)
                self.assertFalse(self.archives())
                self.assertFalse(self.log.exists())

    def test_offsite_uploads_ciphertext_and_sha_and_verifies_both(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        archive = pathlib.Path(result.stdout.strip())
        self.assertEqual(archive.suffix, ".age")
        remote = self.remote / "ramuvi/production"
        self.assertEqual((remote / archive.name).read_bytes(), archive.read_bytes())
        self.assertEqual((remote / (archive.name + ".sha256")).read_bytes(),
                         pathlib.Path(str(archive) + ".sha256").read_bytes())
        self.assertNotIn("decrypt", self.log.read_text())

    def test_offsite_also_ships_encrypted_media_and_keeps_no_plaintext_tar(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        remote = self.remote / "ramuvi/production"
        media = sorted(remote.glob("ramuvi-media-*.tar.age"))
        self.assertEqual(len(media), 1)
        self.assertTrue(media[0].read_bytes().startswith(b"AGE-FAKE-TEST-ONLY:"))
        self.assertTrue((remote / (media[0].name + ".sha256")).exists())
        self.assertEqual(len(list(remote.glob("ramuvi-media-*.manifest"))), 1)
        self.assertEqual(list(self.backups.glob("ramuvi-media-*.tar")), [], "no plaintext media archive kept")

    def test_offsite_media_encryption_failure_preserves_prior_backups_and_cleans_own_plaintext(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "1"}
        first = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        # A deliberately pre-existing legacy plaintext backup must never be deleted by cleanup.
        legacy = self.backups / "ramuvi-media-legacy.tar"
        legacy.write_bytes(b"legacy-recovery")
        old_files = {p.name: p.read_bytes() for p in self.backups.glob("ramuvi-*")}
        remote = self.remote / "ramuvi/production"
        old_remote_media = {p.name: p.read_bytes() for p in remote.glob("ramuvi-media-*")}

        result = self.run_script("backup-offsite.sh", env={**env, "MOCK_MEDIA_AGE_FAIL": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("cifragem da mídia falhou", result.stderr)
        for name, content in old_files.items():
            self.assertEqual((self.backups / name).read_bytes(), content)
        self.assertEqual({p.name for p in self.backups.glob("ramuvi-media-*")},
                         {name for name in old_files if name.startswith("ramuvi-media-")})
        self.assertEqual({p.name: p.read_bytes() for p in remote.glob("ramuvi-media-*")},
                         old_remote_media)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 2)
        self.assertFalse(list(self.backups.glob(".ramuvi-media-stage.*")))
        self.assertFalse(list(self.backups.glob(".ramuvi-check.*")))

    def test_offsite_media_sigterm_cleans_owned_staging_without_rotation(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production",
               "MOCK_MEDIA_AGE_TERM": "1"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 1)
        self.assertFalse(list(self.backups.glob("ramuvi-media-*")))
        self.assertFalse(list(self.backups.glob(".ramuvi-media-stage.*")))
        self.assertFalse(list(self.backups.glob(".ramuvi-check.*")))

    def test_offsite_media_invalid_object_leaves_no_incomplete_local_media(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production"}
        (self.root / "media" / "objects" / "invalid").write_bytes(b"invalid")
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("backup de mídia falhou", result.stderr)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 1)
        self.assertFalse(list(self.backups.glob("ramuvi-media-*")))
        self.assertFalse(list(self.backups.glob(".ramuvi-media-stage.*")))

    def test_offsite_media_verification_failure_cleans_plaintext(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production",
               "MOCK_MEDIA_VERIFY_FAIL": "1"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("backup de mídia inválido", result.stderr)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 1)
        self.assertFalse(list(self.backups.glob("ramuvi-media-*")))
        self.assertFalse(list(self.backups.glob(".ramuvi-media-stage.*")))

    def test_offsite_media_remote_verification_failure_preserves_ciphertext_and_prior_backups(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "1"}
        first = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        old_files = {p.name: p.read_bytes() for p in self.backups.glob("ramuvi-*")}
        result = self.run_script("backup-offsite.sh", env={**env, "MOCK_RCLONE_FAIL": "media-check"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("verificação externa da mídia falhou", result.stderr)
        for name, content in old_files.items():
            self.assertEqual((self.backups / name).read_bytes(), content)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 2)
        self.assertEqual(len(list(self.backups.glob("ramuvi-media-*.tar.age"))), 2)
        self.assertFalse(list(self.backups.glob("ramuvi-media-*.tar")))
        self.assertFalse(list(self.backups.glob(".ramuvi-media-stage.*")))
        self.assertFalse(list(self.backups.glob(".ramuvi-check.*")))

    def test_offsite_rotates_only_after_remote_verified(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production",
               "BACKUP_KEEP_LOCAL": "2"}
        remote = self.remote / "ramuvi/production"
        names = []
        for _ in range(3):
            result = self.run_script("backup-offsite.sh", env=env)
            self.assertEqual(result.returncode, 0, result.stderr)
            names.append(pathlib.Path(result.stdout.strip()).name)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 2)
        for name in names:
            self.assertTrue((remote / name).exists())
            self.assertTrue((remote / (name + ".sha256")).exists())
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age.sha256"))), 2)

    def test_offsite_missing_old_copy_blocks_local_rotation(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production",
               "BACKUP_KEEP_LOCAL": "1"}
        first = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        name = pathlib.Path(first.stdout.strip()).name
        (self.remote / "ramuvi/production" / name).unlink()
        second = self.run_script("backup-offsite.sh", env=env)
        self.assertNotEqual(second.returncode, 0)
        self.assertIn("cópia antiga não comprovada", second.stderr)
        self.assertEqual(len(list(self.backups.glob("ramuvi-*.dump.age"))), 2)

    def test_recovery_marker_binds_all_files_and_requires_media(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "0"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        marker = pathlib.Path(result.stdout.strip() + ".recovery.json")
        data = json.loads(marker.read_text())
        self.assertEqual(len(data["files"]), 5)
        remote = self.remote / "ramuvi/production"
        self.assertEqual((remote / marker.name).read_bytes(), marker.read_bytes())
        check = [str(SCRIPTS / "recovery-point.py"), "verify", str(marker), "--require-media"]
        verify = lambda: subprocess.run(["python3", *check], capture_output=True, text=True)
        self.assertEqual(verify().returncode, 0)
        for entry in data["files"]:
            with self.subTest(entry=entry["name"]):
                path = self.backups / entry["name"]
                before = path.read_bytes()
                path.write_bytes(before + b"tampered")
                self.assertNotEqual(verify().returncode, 0)
                path.write_bytes(before)
        # Missing file, even with valid dump, must not be a complete point.
        media_manifest = self.backups / data["files"][-1]["name"]
        saved = media_manifest.read_bytes()
        media_manifest.unlink()
        self.assertNotEqual(verify().returncode, 0)
        media_manifest.write_bytes(saved)
        data["media"] = None
        marker.write_text(json.dumps(data))
        self.assertNotEqual(verify().returncode, 0)

    def test_marker_failure_never_rotates_or_claims_local_completion(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "1"}
        first = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        old = {p.name: p.read_bytes() for p in self.backups.glob("ramuvi-*")}
        for failure in ("marker-copy", "marker-check"):
            result = self.run_script("backup-offsite.sh", env={**env, "MOCK_RCLONE_FAIL": failure})
            self.assertNotEqual(result.returncode, 0)
            for name, data in old.items():
                self.assertEqual((self.backups / name).read_bytes(), data)
            self.assertEqual(len(list(self.backups.glob("*.recovery.json"))), 1)
            self.assertFalse(list(self.backups.glob(".ramuvi-media-stage.*")))

    def test_missing_remote_media_manifest_blocks_rotation_and_preserves_pair(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "1"}
        first = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        data = json.loads(pathlib.Path(first.stdout.strip() + ".recovery.json").read_text())
        remote_manifest = self.remote / "ramuvi/production" / data["files"][-1]["name"]
        remote_manifest.unlink()
        second = self.run_script("backup-offsite.sh", env=env)
        self.assertNotEqual(second.returncode, 0)
        self.assertIn("cópia antiga não comprovada", second.stderr)
        for entry in data["files"]:
            self.assertTrue((self.backups / entry["name"]).exists())
        self.assertEqual(len(list(self.backups.glob("*.recovery.json"))), 2)

    def test_rotation_preserves_unmarked_legacy_and_removes_only_complete_pair(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "1"}
        self.backups.mkdir()
        legacy = self.backups / "ramuvi-db-20000101T000000Z-1.dump.age"
        legacy.write_bytes(b"legacy ciphertext")
        first = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        old_marker = pathlib.Path(first.stdout.strip() + ".recovery.json")
        old = json.loads(old_marker.read_text())
        second = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(second.returncode, 0, second.stderr)
        self.assertEqual(legacy.read_bytes(), b"legacy ciphertext")
        self.assertFalse(old_marker.exists())
        for entry in old["files"]:
            self.assertFalse((self.backups / entry["name"]).exists())
            self.assertTrue((self.remote / "ramuvi/production" / entry["name"]).exists())
        self.assertEqual(len(list(self.backups.glob("*.recovery.json"))), 1)

    def test_wrong_media_pair_is_refused_even_with_valid_ciphertext_checksums(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "0"}
        first = self.run_script("backup-offsite.sh", env=env)
        second = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(second.returncode, 0, second.stderr)
        data = json.loads(pathlib.Path(second.stdout.strip() + ".recovery.json").read_text())
        temp = self.root / (pathlib.Path(first.stdout.strip()).name + ".recovery.json")
        wrong = subprocess.run(["python3", str(SCRIPTS / "recovery-point.py"), "create", str(self.backups),
                                pathlib.Path(first.stdout.strip()).name, data["media"], str(temp)],
                               capture_output=True, text=True)
        self.assertNotEqual(wrong.returncode, 0)
        self.assertIn("mídia pertence a outro dump", wrong.stderr)
        self.assertFalse(temp.exists())

    def test_recovery_station_limits_media_during_decryption(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "0"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        marker = pathlib.Path(result.stdout.strip() + ".recovery.json")
        workspace = self.root / "workspace"
        workspace.mkdir(mode=0o700)
        identity = self.root / "synthetic-identity"
        identity.write_text("fake test identity only")
        before = self.log.read_text()
        result = self.run_script("verify-recovery-point.sh", marker, workspace, "--confirm-isolated",
                                 env={**env, "BACKUP_AGE_IDENTITY": str(identity),
                                      "BACKUP_MEDIA_STREAM_MAX_BYTES": "1024"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("limite", result.stderr)
        calls = self.log.read_text()[len(before):]
        media_name = json.loads(marker.read_text())["media"]
        self.assertIn("age decrypt stream " + media_name, calls)
        self.assertNotIn("age decrypt file " + media_name, calls)
        self.assertNotIn("docker run", calls)
        self.assertEqual(list(workspace.iterdir()), [])
        self.assertTrue(marker.exists())

    def test_recovery_station_refuses_failed_media_decrypt_even_after_valid_tar(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production", "BACKUP_KEEP_LOCAL": "0"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        marker = pathlib.Path(result.stdout.strip() + ".recovery.json")
        workspace = self.root / "workspace"
        workspace.mkdir(mode=0o700)
        identity = self.root / "synthetic-identity"
        identity.write_text("fake test identity only")
        before = self.log.read_text()
        result = self.run_script("verify-recovery-point.sh", marker, workspace, "--confirm-isolated",
                                 env={**env, "BACKUP_AGE_IDENTITY": str(identity),
                                      "MOCK_MEDIA_DECRYPT_FAIL": "1"})
        self.assertNotEqual(result.returncode, 0)
        calls = self.log.read_text()[len(before):]
        self.assertNotIn("docker run", calls)
        self.assertEqual(list(workspace.iterdir()), [])
        self.assertNotIn("RECOVERY_POINT_RESTORE_VERIFIED", result.stdout)

    def test_recovery_station_refuses_unmarked_or_unprotected_workspace(self):
        workspace = self.root / "workspace"
        workspace.mkdir(mode=0o755)
        # mkdir honors the process umask; deliberately establish the unsafe fixture.
        workspace.chmod(0o755)
        result = self.run_script("verify-recovery-point.sh", self.root / "missing.recovery.json", workspace,
                                 "--confirm-isolated")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("0700", result.stderr)
        self.assertFalse(self.log.exists())

    def test_offsite_error_preserves_local_encrypted_recovery_point(self):
        env = {**self.env, "BACKUP_AGE_RECIPIENT": "age1publiconly",
               "BACKUP_OFFSITE_REMOTE": "test:ramuvi/production",
               "MOCK_RCLONE_FAIL": "check"}
        result = self.run_script("backup-offsite.sh", env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("verificação externa falhou", result.stderr)
        self.assertTrue(list(self.backups.glob("ramuvi-*.dump.age")))
        self.assertTrue(list(self.backups.glob("ramuvi-*.dump.age.sha256")))


if __name__ == "__main__":
    unittest.main()
