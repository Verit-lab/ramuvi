#!/usr/bin/env bash
# v0.13.0 (ADR-0081, docs/v0.13.0/OPERATIONS.md §3): a backup is complete only when the
# database AND the media pass together. Read-only; nothing is restored over live data.
set -Eeuo pipefail
umask 077

fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Uso: scripts/release/verify-media-backup.sh ARQUIVO.tar [--dump DUMP_POSTGRES]

Confere o .sha256 do .tar, que cada objeto tem SHA-256 igual ao nome, que o conteúdo é
exatamente o do manifesto e, com --dump, que toda linha de content_assets do dump tem seu
objeto (pg_restore em container isolado, sem rede). Imprime MEDIA_BACKUP_OK em caso de sucesso.
EOF
}

TAR=""
DUMP=""
while (($#)); do
  case "$1" in
    --dump) (($# >= 2)) || fail "--dump exige um arquivo"; DUMP="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    -*) fail "argumento desconhecido: $1" ;;
    *) [[ -z "$TAR" ]] || fail "informe um único .tar"; TAR="$1"; shift ;;
  esac
done
[[ -n "$TAR" && -f "$TAR" ]] || { usage >&2; fail "arquivo .tar de mídia ausente"; }
MANIFEST="${TAR%.tar}.manifest"
[[ -f "$MANIFEST" ]] || fail "manifesto ausente: $MANIFEST"
[[ -f "$TAR.sha256" ]] || fail "checksum ausente: $TAR.sha256"
(cd "$(dirname "$TAR")" && sha256sum --check --status "$(basename "$TAR").sha256") || fail "checksum do .tar não confere"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -C "$work" -xf "$TAR" || fail "não foi possível ler o .tar"
[[ -d "$work/objects" ]] || fail "o .tar não contém objects/"

find "$work/objects" -type f -print0 | sort -z | while IFS= read -r -d '' object; do
  name="$(basename "$object")"
  [[ "$name" =~ ^[0-9a-f]{64}$ ]] || fail "objeto com nome inválido: $name"
  [[ "$(sha256sum "$object" | cut -d' ' -f1)" == "$name" ]] || fail "objeto corrompido (hash difere do nome): $name"
  printf '%s\t%s\n' "$name" "$(stat -c %s "$object")"
done > "$work/actual" || exit 1
# v0.13.2: a valid manifest of an empty volume has only comment lines. grep exits 1 when it
# selects nothing — that is "zero objects", not an error; any other status (2 = unreadable)
# still fails. Structure is checked first so an arbitrary file is never accepted as empty.
head -n 1 "$MANIFEST" | grep -qx '# ramuvi-media-manifest v1' || fail "manifesto inválido: $MANIFEST"
grep -vE '^#' "$MANIFEST" | grep -vxE '[0-9a-f]{64}'$'\t''[0-9]+' >/dev/null && fail "linha inválida no manifesto"
{ grep -v '^#' "$MANIFEST" || (($? == 1)); } | sort > "$work/expected"
sort "$work/actual" -o "$work/actual"
if ! diff -q "$work/expected" "$work/actual" >/dev/null; then
  missing="$(comm -23 "$work/expected" "$work/actual" | wc -l)"
  extra="$(comm -13 "$work/expected" "$work/actual" | wc -l)"
  fail "conteúdo difere do manifesto (ausentes: $missing, inesperados: $extra)"
fi
objects="$(wc -l < "$work/actual")"

referenced=0
if [[ -n "$DUMP" ]]; then
  [[ -f "$DUMP" ]] || fail "dump inexistente: $DUMP"
  dump_dir="$(cd "$(dirname "$DUMP")" && pwd)"
  docker run --rm --network none -v "$dump_dir:/backup:ro" postgres:17-alpine \
    pg_restore --data-only --table=content_assets -f - "/backup/$(basename "$DUMP")" > "$work/rows.sql" ||
    fail "não foi possível ler content_assets do dump"
  # COPY block: id, owner_ref, sha256, ... (tab separated) until "\."
  awk '/^COPY public\.content_assets /{copy=1; next} copy && /^\\\.$/{copy=0} copy {print $3}' "$work/rows.sql" \
    | sort -u > "$work/referenced"
  referenced="$(wc -l < "$work/referenced")"
  cut -f1 "$work/actual" > "$work/present"
  absent="$(comm -23 "$work/referenced" "$work/present" | wc -l)"
  ((absent == 0)) || fail "$absent objeto(s) referenciado(s) pelo banco ausente(s) no backup de mídia"
fi

printf 'MEDIA_BACKUP_OK objects=%s referenced=%s\n' "$objects" "$referenced"
