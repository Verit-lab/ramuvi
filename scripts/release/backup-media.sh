#!/usr/bin/env bash
# v0.13.0 (ADR-0081, docs/v0.13.0/OPERATIONS.md §2): backup of the content media volume.
# Run AFTER backup-postgres.sh: media objects are immutable and never deleted in v0.13.0, so
# every content_assets row of that dump has its object in this later copy.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUTPUT_DIR="${BACKUP_DIR:-$PROJECT_ROOT/backups}"
MEDIA_DIR=""
PAIRED_DUMP=""
umask 077

fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Uso: scripts/release/backup-media.sh [--output-dir DIRETORIO] [--media-dir DIRETORIO]
                                      [--paired-dump ARQUIVO_DO_DUMP]

Copia os objetos de mídia (imutáveis, nomeados pelo SHA-256) para um .tar, gera o manifesto
"sha256<TAB>bytes" e o checksum do .tar. Cada objeto tem o hash conferido com o nome.
Sem --media-dir, lê o volume do serviço backend do Compose (/var/lib/ramuvi/media).
O caminho do .tar é a única linha em stdout.
EOF
}

while (($#)); do
  case "$1" in
    --output-dir) (($# >= 2)) || fail "--output-dir exige um diretório"; OUTPUT_DIR="$2"; shift 2 ;;
    --media-dir) (($# >= 2)) || fail "--media-dir exige um diretório"; MEDIA_DIR="$2"; shift 2 ;;
    --paired-dump) (($# >= 2)) || fail "--paired-dump exige um arquivo"; PAIRED_DUMP="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) fail "argumento desconhecido: $1" ;;
  esac
done

mkdir -p "$OUTPUT_DIR"
chmod 700 "$OUTPUT_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
base="$OUTPUT_DIR/ramuvi-media-$stamp-$$"
partial="$base.tar.partial"
work="$(mktemp -d)"
trap 'rm -rf "$work" "$partial" "$base.manifest.partial"' EXIT

if [[ -n "$MEDIA_DIR" ]]; then
  [[ -d "$MEDIA_DIR" ]] || fail "diretório de mídia inexistente: $MEDIA_DIR"
  mkdir -p "$MEDIA_DIR/objects"
  tar -C "$MEDIA_DIR" -cf "$partial" objects
else
  (cd "$PROJECT_ROOT" && docker compose exec -T backend sh -c \
    'mkdir -p /var/lib/ramuvi/media/objects && tar -C /var/lib/ramuvi/media -cf - objects') > "$partial" ||
    fail "não foi possível copiar o volume de mídia do backend"
fi

# Manifest from the archived bytes themselves; every object must hash to its own name.
tar -C "$work" -xf "$partial"
count=0
{
  printf '# ramuvi-media-manifest v1\n# created=%s\n' "$stamp"
  [[ -n "$PAIRED_DUMP" ]] && printf '# paired-dump=%s\n' "$(basename "$PAIRED_DUMP")"
  while IFS= read -r -d '' object; do
    name="$(basename "$object")"
    [[ "$name" =~ ^[0-9a-f]{64}$ ]] || fail "objeto com nome inválido no volume: $name"
    actual="$(sha256sum "$object" | cut -d' ' -f1)"
    [[ "$actual" == "$name" ]] || fail "objeto corrompido no volume (hash difere do nome): $name"
    printf '%s\t%s\n' "$name" "$(stat -c %s "$object")"
    count=$((count + 1))
  done < <(find "$work/objects" -type f -print0 | sort -z)
} > "$base.manifest.partial"

mv "$partial" "$base.tar"
mv "$base.manifest.partial" "$base.manifest"
(cd "$OUTPUT_DIR" && sha256sum "$(basename "$base.tar")" > "$(basename "$base.tar").sha256")
printf 'Backup de mídia: %s objeto(s) verificados.\n' "$count" >&2
printf '%s\n' "$base.tar"
