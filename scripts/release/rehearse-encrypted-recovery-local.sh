#!/usr/bin/env bash
# Real encryption and remote-transfer protocol, synthetic data, local rclone destination.
# Never reads an operator rclone config or modifies a pre-existing deployment.
set -Eeuo pipefail
umask 077
[[ $# == 3 && $1 == --backend-jar && $3 == --confirm-synthetic-only ]] || { echo 'Usage: --backend-jar JAR --confirm-synthetic-only' >&2; exit 2; }
jar=$(realpath "$2"); test -f "$jar"
for tool in age age-keygen rclone docker java python3; do command -v "$tool" >/dev/null; done
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
work=$(mktemp -d -t ramuvi-encrypted-drill-XXXXXXXX)
project="ramuvi_encrypted_drill_$$_$(basename "$work" | tr -cd 'a-zA-Z0-9' | tr 'A-Z' 'a-z')"
api_pid=""; owned=0
cleanup(){ result=$?; trap - EXIT; if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; wait "$api_pid" 2>/dev/null || true; fi; if [[ $owned == 1 ]]; then docker compose --project-name "$project" --file "$root/compose.yaml" --env-file "$work/empty.env" down --volumes --remove-orphans >/dev/null 2>&1 || true; fi; rm -rf -- "$work"; exit "$result"; }
trap cleanup EXIT
cd "$root"
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
[[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}' "$(docker context show)")" == unix://* ]] || { echo 'Local Docker socket required' >&2; exit 1; }
[[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")" && -z "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ]] || { echo 'Synthetic project collision' >&2; exit 1; }
touch "$work/empty.env"
export COMPOSE_FILE="$root/compose.yaml" COMPOSE_PROJECT_NAME="$project" COMPOSE_ENV_FILES="$work/empty.env" COMPOSE_DISABLE_ENV_FILE=1
export POSTGRES_BIND=127.0.0.1 POSTGRES_DB=encrypted_drill POSTGRES_USER=encrypted_drill POSTGRES_PASSWORD=synthetic-db-only
export POSTGRES_PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
mkdir -p "$work"/{source,remote,custody,restore,media/objects}
export RCLONE_CONFIG="$work/rclone.conf"
printf '[synthetic]\ntype = local\n' > "$RCLONE_CONFIG"
age-keygen -o "$work/custody/identity.agekey" 2>/dev/null
age-keygen -o "$work/custody/wrong.agekey" 2>/dev/null
export BACKUP_AGE_RECIPIENT=$(age-keygen -y "$work/custody/identity.agekey")
export BACKUP_DIR="$work/source" BACKUP_OFFSITE_REMOTE="synthetic:$work/remote" BACKUP_KEEP_LOCAL=0 BACKUP_MEDIA_DIR="$work/media" BACKUP_REQUIRE_ENCRYPTION=1 BACKUP_REQUIRE_CHECKSUM=1
unset BACKUP_AGE_IDENTITY
# Scope all database commands to the unique project created by this invocation.
owned=1
docker compose --project-name "$project" up --detach --wait postgres >/dev/null
SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$POSTGRES_PORT/$POSTGRES_DB" SPRING_DATASOURCE_USERNAME="$POSTGRES_USER" SPRING_DATASOURCE_PASSWORD="$POSTGRES_PASSWORD" APP_TEACHER_PASSWORD=synthetic-only-teacher APP_MEDIA_ROOT="$work/media" java -Xmx768m -jar "$jar" --server.port=0 --server.address=127.0.0.1 >"$work/api.log" 2>&1 &
api_pid=$!
sql(){ docker compose --project-name "$project" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "$1"; }
ready=0
for _ in {1..90}; do kill -0 "$api_pid" || { tail -12 "$work/api.log" >&2; exit 1; }; if [[ "$(sql "select max(version::integer) from flyway_schema_history where success" 2>/dev/null || true)" == 92 ]]; then ready=1; break; fi; sleep 1; done
[[ $ready == 1 ]]
kill "$api_pid"; wait "$api_pid" 2>/dev/null || true; api_pid=""
marker="SYNTHETIC_ENCRYPTED_RECOVERY_$$"
printf '%s' "$marker" > "$work/payload.bin"
sha=$(sha256sum "$work/payload.bin" | cut -d' ' -f1)
mkdir -p "$work/media/objects/${sha:0:2}/${sha:2:2}"
cp "$work/payload.bin" "$work/media/objects/${sha:0:2}/${sha:2:2}/$sha"
asset=$(python3 -c 'import uuid;print(uuid.uuid4())')
sql "create table recovery_drill_probe(marker text primary key); insert into recovery_drill_probe values ('$marker'); insert into content_assets(id,owner_ref,sha256,mime_type,size_bytes) values ('$asset','synthetic-drill','$sha','image/png',$(stat -c %s "$work/payload.bin"));" >/dev/null
backup=$(scripts/release/backup-offsite.sh)
name=$(basename "$backup")
# Recover from the separate destination, not the original local copy.
find "$work/source" -maxdepth 1 -type f \( -name '*.dump' -o -name '*.tar' \) -print -quit | grep -q . && { echo 'Plaintext staging found' >&2; exit 1; } || true
rclone copy "synthetic:$work/remote" "$work/restore" >/dev/null
python3 scripts/release/recovery-point.py verify "$work/restore/$name.recovery.json" --require-media >/dev/null
mapfile -t files < <(python3 scripts/release/recovery-point.py verify "$work/restore/$name.recovery.json" --require-media --list-files)
media=""; for f in "${files[@]}"; do [[ "$f" != *.tar.age ]] || media="$f"; done
[[ -n "$media" ]]
if age -d -i "$work/custody/wrong.agekey" "$work/restore/$name" >/dev/null 2>&1; then echo 'Wrong key accepted' >&2; exit 1; fi
cp "$work/restore/$name" "$work/tampered.age"
python3 - "$work/tampered.age" <<'PY'
import sys
with open(sys.argv[1],'r+b') as f:
 f.seek(-1,2);b=f.read(1);f.seek(-1,2);f.write(bytes([b[0]^1]))
PY
if age -d -i "$work/custody/identity.agekey" "$work/tampered.age" >/dev/null 2>&1; then echo 'Tampered ciphertext accepted' >&2; exit 1; fi
age -d -i "$work/custody/identity.agekey" -o "$work/restore/verified.dump" "$work/restore/$name"
(cd "$work/restore" && sha256sum verified.dump >verified.dump.sha256)
age -d -i "$work/custody/identity.agekey" -o "$work/restore/${media%.age}" "$work/restore/$media"
(cd "$work/restore" && sha256sum "${media%.age}" >"${media%.age}.sha256")
scripts/release/verify-backup.sh "$work/restore/verified.dump" >/dev/null
scripts/release/verify-media-backup.sh "$work/restore/${media%.age}" --dump "$work/restore/verified.dump"
# Destructive restore script is scoped to this self-created project only.
BACKUP_AGE_IDENTITY="$work/custody/identity.agekey" scripts/release/restore-postgres.sh "$work/restore/$name" --confirm-replace >/dev/null
[[ "$(sql 'select marker from recovery_drill_probe')" == "$marker" ]]
[[ "$(sql "select sha256 from content_assets where id='$asset'")" == "$sha" ]]
tar -xOf "$work/restore/${media%.age}" "objects/${sha:0:2}/${sha:2:2}/$sha" | cmp - "$work/payload.bin"
echo 'ENCRYPTED_RECOVERY_LOCAL_PASS=1 FLYWAY=92 WRONG_KEY_REJECTED=1 TAMPER_REJECTED=1 DB_MEDIA_RESTORED=1 DESTINATION=LOCAL_EMULATION'
