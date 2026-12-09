#!/usr/bin/env python3
"""Isolated binary rollback rehearsal, using synthetic data only.

Never points at an existing database. The operator supplies exact
artifacts; their hashes and embedded migration lineage are checked.
This is not production backup/restore or release authorization.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import urllib.request
import uuid
import zipfile


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def artifact(path, version, expected):
    with zipfile.ZipFile(path) as jar:
        versions = sorted(int(match.group(1)) for name in jar.namelist()
                          if (match := re.search(r"/db/migration/V(\d+)__[^/]+\.sql$", name)))
        info = jar.read("META-INF/build-info.properties").decode()
    check(versions == expected and f"build.version={version}" in info.splitlines(),
          f"Artifact {version}: unexpected version or migration history")
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    print(f"ARTIFACT_VERSION={version} SCHEMA={versions[-1]} SHA256={digest}", flush=True)


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--old-jar", type=Path, required=True)
    parser.add_argument("--candidate-jar", type=Path, required=True)
    parser.add_argument("--confirm-synthetic-only", action="store_true", required=True)
    args = parser.parse_args()
    old, candidate = args.old_jar.resolve(strict=True), args.candidate_jar.resolve(strict=True)
    old_versions = list(range(1, 87))
    candidate_versions = [n for n in range(1, 93) if n != 88]
    artifact(old, "0.13.7", old_versions)
    artifact(candidate, "0.14.0", candidate_versions)

    name = "ramuvi-v014-rollback-" + uuid.uuid4().hex
    password = "synthetic-" + uuid.uuid4().hex
    database, user = "rollback_qa", "rollback_qa"
    api = None
    created = False
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with tempfile.TemporaryDirectory(prefix=name + "-") as scratch:
        work = Path(scratch)

        def sql(query, db=database):
            return run("docker", "exec", name, "psql", "-X", "-v", "ON_ERROR_STOP=1",
                       "-U", user, "-d", db, "-At", "-c", query,
                       capture_output=True, text=True).stdout.strip()

        def stop_api():
            nonlocal api
            if api is not None:
                api.terminate()
                try:
                    api.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    api.kill()
                    api.wait()
                api = None

        def start_api(jar, version, label):
            nonlocal api
            log = work / (label + ".log")
            env = {key: os.environ[key] for key in ("PATH", "HOME", "LANG", "JAVA_HOME") if key in os.environ}
            env.update(SPRING_DATASOURCE_URL=f"jdbc:postgresql://127.0.0.1:{db_port}/{database}",
                       SPRING_DATASOURCE_USERNAME=user, SPRING_DATASOURCE_PASSWORD=password,
                       APP_TEACHER_USERNAME="rollback_qa", APP_TEACHER_PASSWORD=password,
                       APP_MEDIA_ROOT=str(work / "media"), APP_SESSION_TEAMS_ENABLED="false",
                       APP_FRONTEND_URL="http://127.0.0.1:3000",
                       APP_ALLOWED_ORIGIN_PATTERNS="http://127.0.0.1:3000")
            with log.open("w") as output:
                api = subprocess.Popen(["java", "-jar", str(jar), "--server.port=0", "--server.address=127.0.0.1"],
                                       cwd=work, env=env, stdout=output, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + 90
            while time.monotonic() < deadline and api.poll() is None:
                match = re.search(r"Tomcat started on port (\d+)", log.read_text(errors="replace"))
                if match:
                    try:
                        with opener.open(f"http://127.0.0.1:{match.group(1)}/api/health/ready", timeout=2) as response:
                            health = json.load(response)
                        if health["status"] == health["database"] == "UP" and health["version"] == version:
                            print(f"API_READY={label} VERSION={version}", flush=True)
                            return
                    except (OSError, ValueError, KeyError):
                        pass
                time.sleep(1)
            print(log.read_text(errors="replace")[-3000:], flush=True)
            raise RuntimeError(f"API did not become ready: {label}")

        def history(expected):
            actual = sql("select string_agg(version, ',' order by version::integer) from flyway_schema_history where success")
            check(actual == ",".join(map(str, expected)), "Unexpected restored schema history")

        try:
            run("docker", "run", "-d", "--rm", "--pull=never", "--name", name,
                "-p", "127.0.0.1::5432", "-e", f"POSTGRES_USER={user}",
                "-e", f"POSTGRES_PASSWORD={password}", "-e", f"POSTGRES_DB={database}",
                "postgres:17-alpine", stdout=subprocess.DEVNULL)
            created = True
            binding = run("docker", "port", name, "5432/tcp", capture_output=True, text=True).stdout.strip()
            check(re.fullmatch(r"127\.0\.0\.1:\d+", binding), "Unexpected database binding")
            db_port = int(binding.rsplit(":", 1)[1])
            for _ in range(45):
                if subprocess.run(["docker", "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", user, "-d", database],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                    break
                time.sleep(1)
            else:
                raise RuntimeError("Disposable PostgreSQL not ready")

            start_api(old, "0.13.7", "old")
            history(old_versions)
            stop_api()
            sql("""
              insert into classrooms(id,name,code) values ('11111111-1111-4111-8111-111111111111','QA ROLLBACK','ROLLBACK14');
              insert into students(id,name,registration) values ('22222222-2222-4222-8222-222222222222','QA ALUNO','QA-RB-01');
              insert into enrollments(id,classroom_id,student_id) values ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
              insert into class_sessions(id,classroom_id,title,status) values ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','QA SESSAO','ACTIVE');
              insert into session_participants(id,session_id,student_id,present,connected,access_token_hash) values ('55555555-5555-4555-8555-555555555555','33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222',true,true,repeat('a',64));
              insert into student_accounts(id,student_id) values ('88888888-8888-4888-8888-888888888888','22222222-2222-4222-8222-222222222222');
              insert into score_events(id,classroom_id,student_id,session_id,points,category,description,source) values ('66666666-6666-4666-8666-666666666666','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333',7,'BONUS','QA BONUS','MANUAL');
              insert into score_events(id,classroom_id,student_id,session_id,points,category,description,source,reversal_of) values ('77777777-7777-4777-8777-777777777777','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333',-7,'ADJUSTMENT','QA REVERSAO','MANUAL','66666666-6666-4666-8666-666666666666');
            """)
            fingerprint_query = """select concat_ws('|',
              (select count(*) from classrooms where code='ROLLBACK14'),
              (select count(*) from students where registration='QA-RB-01'),
              (select count(*) from enrollments),
              (select count(*) from session_participants where present),
              (select count(*) from student_accounts),
              (select count(*) from score_events),
              (select coalesce(sum(points),0) from score_events),
              (select count(*) from score_events where reversal_of='66666666-6666-4666-8666-666666666666'))"""
            fingerprint = sql(fingerprint_query)
            check(fingerprint == "1|1|1|1|1|2|0|1", "Unexpected synthetic fingerprint")
            dump = work / "v86.dump"
            with dump.open("wb") as output:
                run("docker", "exec", name, "pg_dump", "-U", user, "-d", database, "-Fc",
                    "--no-owner", "--no-privileges", stdout=output)
            digest = hashlib.sha256(dump.read_bytes()).hexdigest()
            print(f"PRE_UPGRADE_V86_SHA256={digest} FINGERPRINT={fingerprint}", flush=True)

            start_api(candidate, "0.14.0", "candidate")
            history(candidate_versions)
            check(sql(fingerprint_query) == fingerprint, "Upgrade changed synthetic academic records")
            check(sql("select (access_token_hash is null and not connected and access_identity_id is null)::text from session_participants") == "true",
                  "V90 did not invalidate unproven linked token")
            check(sql("select to_regclass('public.session_teams') is not null and to_regclass('public.activity_availability') is not null") == "t",
                  "New contracts absent")
            print("UPGRADE_V86_V92_DATA_AND_CREDENTIAL_POLICY=PASS", flush=True)
            stop_api()

            check(hashlib.sha256(dump.read_bytes()).hexdigest() == digest, "Pre-upgrade dump changed")
            sql("drop database rollback_qa with (force)", "postgres")
            sql("create database rollback_qa owner rollback_qa", "postgres")
            with dump.open("rb") as source:
                run("docker", "exec", "-i", name, "pg_restore", "-U", user, "-d", database,
                    "--no-owner", "--no-privileges", "--exit-on-error", stdin=source)
            history(old_versions)
            check(sql(fingerprint_query) == fingerprint, "Restore changed academic records")
            check(sql("select to_regclass('public.session_teams') is null and to_regclass('public.activity_availability') is null") == "t",
                  "V92 structures survived rollback")
            check(sql("select (access_token_hash=repeat('a',64))::text from session_participants") == "true",
                  "Restored V86 credential does not match original")
            # A plain V86 restore reverses the V90 security invalidation. Apply the
            # equivalent V86-compatible data policy while no API is running.
            # This is a synthetic rehearsal, not a command against live data.
            sql("""
                update session_participants p
                   set access_token_hash=null, connected=false, left_at=clock_timestamp()
                 where p.access_token_hash is not null
                   and exists (select 1 from class_sessions s where s.id=p.session_id and s.status='ACTIVE')
                   and exists (select 1 from student_accounts a where a.student_id=p.student_id);
            """)
            check(sql("select (access_token_hash is null and not connected and left_at is not null)::text from session_participants") == "true",
                  "Rollback reopened a revoked participant credential")
            check(sql(fingerprint_query) == fingerprint, "Credential invalidation changed academic records")
            print("ROLLBACK_V86_REAPPLY_V90_CREDENTIAL_INVALIDATION=PASS", flush=True)
            start_api(old, "0.13.7", "rollback")
            check(sql(fingerprint_query) == fingerprint, "Old API changed restored records")
            check(sql("select (access_token_hash is null and not connected)::text from session_participants") == "true",
                  "Old API restored a revoked participant credential")
            print("ROLLBACK_V92_TO_V86_OLD_BINARY_READY=PASS", flush=True)
            print("NOTICE: production rollback must keep traffic suspended during restore and credential invalidation; reconcile writes after the backup and verify authentication before reopening.", flush=True)
        finally:
            stop_api()
            if created:
                run("docker", "rm", "-f", name, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
