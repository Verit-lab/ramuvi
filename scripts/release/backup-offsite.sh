#!/usr/bin/env bash
# Scheduled production backup: encrypted locally, copied offsite and VERIFIED
# by downloading the remote ciphertext. No restore is performed on production.
set -Eeuo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUTPUT_DIR="${BACKUP_DIR:-$PROJECT_ROOT/backups}"
REMOTE="${BACKUP_OFFSITE_REMOTE:-}"
RECIPIENT="${BACKUP_AGE_RECIPIENT:-}"
KEEP_LOCAL="${BACKUP_KEEP_LOCAL:-0}"
# v0.13.0 (ADR-0081): once the schema holds media, the dump alone is not a backup.
MEDIA_DIR="${BACKUP_MEDIA_DIR:-}"   # tests only; production reads the backend volume
MEDIA_MAX_BYTES="${BACKUP_MEDIA_STREAM_MAX_BYTES:-4294967296}" # 4 GiB, incl. TAR overhead

fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

[[ -n "$RECIPIENT" ]] ||
  fail "BACKUP_AGE_RECIPIENT obrigatório: não gerar cópia pessoal sem criptografia"
[[ "$REMOTE" =~ ^[A-Za-z0-9_-]+:.+ ]] ||
  fail "BACKUP_OFFSITE_REMOTE obrigatório (exemplo: ramuvi-backups:producao)"
# Canonical decimal: avoid Bash interpreting leading zero as octal or overflowing.
[[ "$KEEP_LOCAL" =~ ^(0|[1-9][0-9]{0,8})$ ]] ||
  fail "BACKUP_KEEP_LOCAL deve ser decimal entre 0 e 999999999, sem zeros à esquerda"
command -v age >/dev/null 2>&1 || fail "age não instalado"
command -v rclone >/dev/null 2>&1 || fail "rclone não instalado"
command -v flock >/dev/null 2>&1 || fail "flock não instalado"
command -v python3 >/dev/null 2>&1 || fail "python3 não instalado"
[[ "$MEDIA_MAX_BYTES" =~ ^[1-9][0-9]{0,12}$ ]] && (( MEDIA_MAX_BYTES >= 1024 && MEDIA_MAX_BYTES <= 1099511627776 )) ||
  fail "BACKUP_MEDIA_STREAM_MAX_BYTES deve estar entre 1024 e 1099511627776"

mkdir -p "$OUTPUT_DIR"
chmod 700 "$OUTPUT_DIR"
exec 9>"$OUTPUT_DIR/.ramuvi-backup.lock"
flock -n 9 || fail "outro backup Ramuvi já está em andamento"

# No early retention: never delete the previous local recovery point BEFORE
# proving that the new encrypted copy exists and is readable offsite.
backup_file="$(BACKUP_REQUIRE_ENCRYPTION=1 BACKUP_KEEP=0 "$SCRIPT_DIR/backup-postgres.sh" --output-dir "$OUTPUT_DIR")"
[[ "$backup_file" == *.dump.age && -s "$backup_file" ]] ||
  fail "backup criptografado indisponível"
checksum_file="${backup_file}.sha256"
[[ -s "$checksum_file" ]] || fail "checksum do backup não encontrado"
(cd "$(dirname "$backup_file")" && sha256sum --check "$(basename "$checksum_file")" >&2) ||
  fail "checksum local inválido; cópia externa cancelada"

remote_root="${REMOTE%/}"
name="$(basename "$backup_file")"
rclone copyto "$backup_file" "$remote_root/$name" >&2
rclone copyto "$checksum_file" "$remote_root/$name.sha256" >&2

check_file="$(mktemp "$OUTPUT_DIR/.ramuvi-check.XXXXXXXX")"
media_stage=""
cleanup() {
  # Only remove paths owned by this invocation. Never scan old backups.
  rm -f -- "$check_file"
  if [[ -n "$media_stage" ]]; then
    rm -rf -- "$media_stage"
  fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n%s\n' "$name" "$name.sha256" > "$check_file"
# This reads the actual remote bytes; size-only checks are insufficient for PII.
rclone check --one-way --download --files-from "$check_file" "$OUTPUT_DIR" "$remote_root" >&2 ||
  fail "verificação externa falhou: backup local preservado, sem rotação"

media_name=""
require_media=()
if compgen -G "$PROJECT_ROOT/backend/src/main/resources/db/migration/V76__*.sql" >/dev/null; then
  require_media=(--require-media)
  # Hash and validate the exact TAR bytes while forwarding them to age.
  # No clear TAR or extracted object is written to the backup host.
  media_stage="$(mktemp -d "$OUTPUT_DIR/.ramuvi-media-stage.XXXXXXXX")"
  media_base="ramuvi-media-$(date -u +%Y%m%dT%H%M%SZ)-$$"
  media_name="$media_base.tar.age"
  manifest_name="$media_base.manifest"
  media_stream() {
    if [[ -n "$MEDIA_DIR" ]]; then
      tar -C "$MEDIA_DIR" -cf - objects
    else
      (cd "$PROJECT_ROOT" && docker compose exec -T backend sh -c \
        'mkdir -p /var/lib/ramuvi/media/objects && tar -C /var/lib/ramuvi/media -cf - objects')
    fi
  }
  if media_stream | python3 "$SCRIPT_DIR/validate-media-stream.py" \
      --manifest "$media_stage/$manifest_name" --paired-dump "$name" --max-bytes "$MEDIA_MAX_BYTES" \
      | age --recipient "$RECIPIENT" --output "$media_stage/$media_name.partial"; then
    :
  else
    statuses=("${PIPESTATUS[@]}")
    (( statuses[2] == 0 )) || fail "cifragem da mídia falhou"
    (( statuses[1] == 0 )) || fail "backup de mídia falhou: backup de mídia inválido"
    fail "backup de mídia falhou"
  fi
  [[ -s "$media_stage/$media_name.partial" && -s "$media_stage/$manifest_name" ]] ||
    fail "backup de mídia inválido"
  mv -- "$media_stage/$media_name.partial" "$media_stage/$media_name"
  (cd "$media_stage" && sha256sum "$media_name" > "$media_name.sha256")
  for file in "$media_name" "$media_name.sha256" "$manifest_name"; do
    mv -- "$media_stage/$file" "$OUTPUT_DIR/$file"
  done
  rm -rf -- "$media_stage"
  media_stage=""
  for file in "$media_name" "$media_name.sha256" "$manifest_name"; do
    rclone copyto "$OUTPUT_DIR/$file" "$remote_root/$file" >&2
  done
  printf '%s\n%s\n%s\n' "$media_name" "$media_name.sha256" "$manifest_name" > "$check_file"
  rclone check --one-way --download --files-from "$check_file" "$OUTPUT_DIR" "$remote_root" >&2 ||
    fail "verificação externa da mídia falhou: backup local preservado, sem rotação"
fi

# Publish the completeness marker LAST, after ciphertext + sidecars have been
# checked by reading remote bytes. A failed run leaves only unmarked artifacts.
# This marker is not proof of decryptability or dump/media referential integrity.
marker_name="$name.recovery.json"
media_stage="$(mktemp -d "$OUTPUT_DIR/.ramuvi-media-stage.XXXXXXXX")"
python3 "$SCRIPT_DIR/recovery-point.py" create "$OUTPUT_DIR" "$name" "$media_name" "$media_stage/$marker_name" ||
  fail "ponto de recuperação local inválido"
rclone copyto "$media_stage/$marker_name" "$remote_root/$marker_name" >&2
printf '%s\n' "$marker_name" > "$check_file"
rclone check --one-way --download --files-from "$check_file" "$media_stage" "$remote_root" >&2 ||
  fail "marcador remoto não comprovado; sem rotação"
mv -- "$media_stage/$marker_name" "$OUTPUT_DIR/$marker_name"
rm -rf -- "$media_stage"
media_stage=""
python3 "$SCRIPT_DIR/recovery-point.py" verify "$OUTPUT_DIR/$marker_name" "${require_media[@]}" >&2 ||
  fail "ponto de recuperação local inválido"

if (( KEEP_LOCAL > 0 )); then
  # Only complete, independently verified sets participate in rotation.
  # Unmarked/legacy copies are never removed. Remove the local marker first
  # so an interruption cannot advertise a partly deleted set as complete.
  candidates="$(python3 "$SCRIPT_DIR/recovery-point.py" rotation-candidates "$OUTPUT_DIR" "$KEEP_LOCAL" "${require_media[@]}")" ||
    fail "ponto antigo inválido: rotação local suspensa"
  if [[ -n "$candidates" ]]; then
    mapfile -t old_markers <<< "$candidates"
    for old in "${old_markers[@]}"; do
      files="$(python3 "$SCRIPT_DIR/recovery-point.py" verify "$OUTPUT_DIR/$old" "${require_media[@]}" --list-files)" ||
        fail "ponto antigo inválido: rotação local suspensa"
      printf '%s\n' "$files" > "$check_file"
      rclone check --one-way --download --files-from "$check_file" "$OUTPUT_DIR" "$remote_root" >&2 ||
        fail "cópia antiga não comprovada no destino: rotação local suspensa"
      mapfile -t artifacts <<< "$files"
      rm -- "$OUTPUT_DIR/$old"
      for file in "${artifacts[@]}"; do
        [[ "$file" == "$old" ]] || rm -- "$OUTPUT_DIR/$file"
      done
    done
  fi
fi

printf 'Backup cifrado, SHA-256 e cópia externa verificada: %s%s\n' "$name" "${media_name:+ + $media_name}" >&2
printf '%s\n' "$backup_file"
