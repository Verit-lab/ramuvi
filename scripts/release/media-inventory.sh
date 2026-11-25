#!/usr/bin/env bash
# v0.13.0 (ADR-0081, docs/v0.13.0/OPERATIONS.md §4): DRY-RUN inventory of content media.
# Never deletes anything: retention/LGPD policy is a pending human decision.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
umask 077
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
[[ "${1:-}" != "-h" && "${1:-}" != "--help" ]] || {
  printf 'Uso: scripts/release/media-inventory.sh\nRelatório somente leitura de linhas sem arquivo, arquivos sem linha e assets sem referência.\n'
  exit 0
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
psql() {
  docker compose exec -T postgres sh -c 'psql -X -q -t -A -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<<"$1"
}

psql "select sha256 from content_assets order by 1;" | sort -u > "$work/rows" || fail "banco indisponível"
docker compose exec -T backend sh -c 'find /var/lib/ramuvi/media/objects -type f -exec basename {} \; 2>/dev/null' \
  | sort -u > "$work/files" || fail "volume de mídia indisponível"
# Conservative reference check (text search over every body that can hold a reference,
# including frozen copies): it may keep an orphan, it never marks a referenced asset as orphan.
psql "
select a.id from content_assets a
 where not exists (select 1 from learning_resources r where r.body like '%ramuvi-asset:' || a.id || '%')
   and not exists (select 1 from journey_stages s where s.resource_snapshot_body like '%ramuvi-asset:' || a.id || '%')
   and not exists (select 1 from learning_resource_snapshots n where n.body like '%ramuvi-asset:' || a.id || '%')
   and not exists (select 1 from arena_material_publications p where p.snapshot_body like '%ramuvi-asset:' || a.id || '%')
   and not exists (select 1 from journey_overwrite_snapshots o where o.snapshot::text like '%ramuvi-asset:' || a.id || '%')
 order by a.created_at;" > "$work/unreferenced" || fail "consulta de referências falhou"

missing="$(comm -23 "$work/rows" "$work/files" | wc -l)"
stray="$(comm -13 "$work/rows" "$work/files" | wc -l)"
unreferenced="$(grep -c . "$work/unreferenced" || true)"
printf 'MEDIA_INVENTORY rows=%s files=%s rows_without_file=%s files_without_row=%s unreferenced_assets=%s\n' \
  "$(wc -l < "$work/rows")" "$(wc -l < "$work/files")" "$missing" "$stray" "$unreferenced"
if ((missing > 0)); then
  printf 'CRÍTICO: objetos ausentes (restaure do backup de mídia):\n' >&2
  comm -23 "$work/rows" "$work/files" >&2
  exit 2
fi
printf 'Nenhum arquivo foi apagado (modo somente relatório).\n' >&2
