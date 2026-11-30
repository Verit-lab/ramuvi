#!/usr/bin/env bash
# Recovery station ONLY. Verifies a downloaded complete point, never replaces
# a running database. The operator owns the workspace and private identity.
set -Eeuo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
[[ $# == 3 && "$3" == --confirm-isolated ]] ||
  fail "uso: verify-recovery-point.sh MARCADOR.recovery.json DIRETORIO_PRIVADO --confirm-isolated"
marker="$1"
workspace="$2"
[[ -d "$workspace" && ! -L "$workspace" && -O "$workspace" && "$(stat -c %a "$workspace")" == 700 ]] ||
  fail "workspace de recuperação deve ser diretório próprio com permissão 0700"
[[ -n "${BACKUP_AGE_IDENTITY:-}" && -f "$BACKUP_AGE_IDENTITY" ]] ||
  fail "BACKUP_AGE_IDENTITY obrigatório na estação de recuperação"
command -v age >/dev/null || fail "age não instalado"
files="$(python3 "$SCRIPT_DIR/recovery-point.py" verify "$marker" --require-media --list-files)" ||
  fail "ponto de recuperação incompleto ou corrompido"
mapfile -t names <<< "$files"
[[ ${#names[@]} == 6 ]] || fail "conjunto banco/mídia obrigatório"
directory="$(cd "$(dirname "$marker")" && pwd)"
work="$(mktemp -d "$workspace/ramuvi-recovery.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
# age authenticates encrypted contents. Use a distinct private workspace;
# it can contain cleartext, so it must be on an approved protected volume.
dump="$work/${names[0]%.age}"
media="$work/${names[2]%.age}"
age --decrypt --identity "$BACKUP_AGE_IDENTITY" --output "$dump" "$directory/${names[0]}"
# Bound the clear TAR while decrypting, before the legacy extraction verifier.
# pipefail also rejects an age failure after a complete-looking TAR. No restore
# runs until both age authentication and canonical validation have succeeded.
age --decrypt --identity "$BACKUP_AGE_IDENTITY" "$directory/${names[2]}" |
  python3 "$SCRIPT_DIR/validate-media-stream.py" --manifest "$work/rebuilt.manifest" \
    --paired-dump "${names[0]}" --max-bytes "${BACKUP_MEDIA_STREAM_MAX_BYTES:-4294967296}" > "$media"
diff -u <(grep -v '^# created=' "$directory/${names[4]}") \
        <(grep -v '^# created=' "$work/rebuilt.manifest") >/dev/null ||
  fail "manifesto não corresponde à mídia descriptografada"
cp -- "$directory/${names[4]}" "${media%.tar}.manifest"
(cd "$work" && sha256sum "$(basename "$dump")" > "$(basename "$dump").sha256" &&
  sha256sum "$(basename "$media")" > "$(basename "$media").sha256")
# Both helpers use isolated PostgreSQL containers with --network none.
TMPDIR="$work" "$SCRIPT_DIR/verify-media-backup.sh" "$media" --dump "$dump"
BACKUP_REQUIRE_CHECKSUM=1 "$SCRIPT_DIR/verify-backup.sh" "$dump"
printf 'RECOVERY_POINT_RESTORE_VERIFIED\n'
