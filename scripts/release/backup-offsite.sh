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
KEEP_LOCAL="${BACKUP_KEEP_LOCAL:-14}"
# v0.13.0 (ADR-0081): once the schema holds media, the dump alone is not a backup.
MEDIA_DIR="${BACKUP_MEDIA_DIR:-}"   # tests only; production reads the backend volume

fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

[[ -n "$RECIPIENT" ]] ||
  fail "BACKUP_AGE_RECIPIENT obrigatório: não gerar cópia pessoal sem criptografia"
[[ "$REMOTE" =~ ^[A-Za-z0-9_-]+:.+ ]] ||
  fail "BACKUP_OFFSITE_REMOTE obrigatório (exemplo: ramuvi-backups:producao)"
[[ "$KEEP_LOCAL" =~ ^[0-9]+$ ]] ||
  fail "BACKUP_KEEP_LOCAL deve ser inteiro >= 0"
command -v age >/dev/null 2>&1 || fail "age não instalado"
command -v rclone >/dev/null 2>&1 || fail "rclone não instalado"
command -v flock >/dev/null 2>&1 || fail "flock não instalado"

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
trap 'rm -f -- "$check_file"' EXIT
printf '%s\n%s\n' "$name" "$name.sha256" > "$check_file"
# This reads the actual remote bytes; size-only checks are insufficient for PII.
rclone check --one-way --download --files-from "$check_file" "$OUTPUT_DIR" "$remote_root" >&2 ||
  fail "verificação externa falhou: backup local preservado, sem rotação"

media_name=""
if compgen -G "$PROJECT_ROOT/backend/src/main/resources/db/migration/V76__*.sql" >/dev/null; then
  # Media AFTER the verified dump (immutable, never-deleted objects): every row of that dump
  # has its object here. Encrypted like the dump; no plaintext archive is kept.
  media_args=(--output-dir "$OUTPUT_DIR" --paired-dump "$backup_file")
  [[ -n "$MEDIA_DIR" ]] && media_args+=(--media-dir "$MEDIA_DIR")
  media_tar="$("$SCRIPT_DIR/backup-media.sh" "${media_args[@]}")" || fail "backup de mídia falhou"
  "$SCRIPT_DIR/verify-media-backup.sh" "$media_tar" >&2 || fail "backup de mídia inválido"
  age --recipient "$RECIPIENT" --output "$media_tar.age.partial" < "$media_tar" ||
    { rm -f -- "$media_tar.age.partial"; fail "cifragem da mídia falhou"; }
  mv -- "$media_tar.age.partial" "$media_tar.age"
  rm -f -- "$media_tar" "$media_tar.sha256"
  (cd "$OUTPUT_DIR" && sha256sum "$(basename "$media_tar.age")" > "$(basename "$media_tar.age").sha256")
  media_name="$(basename "$media_tar.age")"
  manifest_name="$(basename "${media_tar%.tar}.manifest")"
  for file in "$media_name" "$media_name.sha256" "$manifest_name"; do
    rclone copyto "$OUTPUT_DIR/$file" "$remote_root/$file" >&2
  done
  printf '%s\n%s\n%s\n' "$media_name" "$media_name.sha256" "$manifest_name" > "$check_file"
  rclone check --one-way --download --files-from "$check_file" "$OUTPUT_DIR" "$remote_root" >&2 ||
    fail "verificação externa da mídia falhou: backup local preservado, sem rotação"
fi

if (( KEEP_LOCAL > 0 )); then
  shopt -s nullglob
  # Media archives rotate under the same rule (only after the remote copy is proven).
  for pattern in "ramuvi-*.dump.age" "ramuvi-media-*.tar.age"; do
  archives=("$OUTPUT_DIR"/$pattern)
  [[ "$pattern" == "ramuvi-*.dump.age" ]] && archives=("${archives[@]/*ramuvi-media-*/}")
  mapfile -t archives < <(printf '%s\n' "${archives[@]}" | grep -v '^$' || true)
  if (("${#archives[@]}" > KEEP_LOCAL)); then
    # Newest-first; daily backups use timestamped names. Only delete an older
    # backup after rechecking both remote ciphertext and its checksum.
    mapfile -t sorted_archives < <(ls -1t -- "${archives[@]}")
    for ((i=KEEP_LOCAL; i<${#sorted_archives[@]}; i++)); do
      old="${sorted_archives[i]}"
      [[ -f "$old" && -f "${old}.sha256" ]] || continue
      printf '%s\n%s\n' "$(basename "$old")" "$(basename "$old").sha256" > "$check_file"
      rclone check --one-way --download --files-from "$check_file" "$OUTPUT_DIR" "$remote_root" >&2 ||
        fail "cópia antiga não comprovada no destino: rotação local suspensa"
      rm -f -- "$old" "${old}.sha256" "${old%.tar.age}.manifest"
    done
  fi
  done
fi

printf 'Backup cifrado, SHA-256 e cópia externa verificada: %s%s\n' "$name" "${media_name:+ + $media_name}" >&2
printf '%s\n' "$backup_file"
