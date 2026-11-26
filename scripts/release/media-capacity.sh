#!/usr/bin/env bash
# v0.13.1 I9 (docs/v0.13.1/OPERATIONS.md): READ-ONLY occupancy signal for the media volume.
# Prints one machine-readable line and exits 0 (OK), 1 (WARN) or 2 (CRIT) so a timer, cron or
# external monitor can alert. Never deletes or moves anything.
set -Eeuo pipefail
umask 077
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 3; }
usage() {
  cat <<'USAGE'
Uso: scripts/release/media-capacity.sh [--media-dir DIR] [--warn-pct N] [--crit-pct N] [--min-free-bytes N]

Sem --media-dir, mede /var/lib/ramuvi/media dentro do container backend (docker compose).
Limiares padrão: WARN a partir de 80% de uso, CRIT a partir de 90% ou quando o espaço livre
fica abaixo de 2× APP_MEDIA_MIN_FREE_BYTES (o backend recusa uploads abaixo de 1×).
Saída: MEDIA_CAPACITY status=OK|WARN|CRIT used_pct=.. free_bytes=.. media_bytes=.. objects=..
USAGE
}

MEDIA_DIR=""
WARN_PCT=80
CRIT_PCT=90
MIN_FREE="${APP_MEDIA_MIN_FREE_BYTES:-1073741824}"
while (($#)); do
  case "$1" in
    --media-dir) MEDIA_DIR="${2:?--media-dir exige um diretório}"; shift 2 ;;
    --warn-pct) WARN_PCT="${2:?}"; shift 2 ;;
    --crit-pct) CRIT_PCT="${2:?}"; shift 2 ;;
    --min-free-bytes) MIN_FREE="${2:?}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) fail "opção desconhecida: $1" ;;
  esac
done
for value in "$WARN_PCT" "$CRIT_PCT" "$MIN_FREE"; do
  [[ "$value" =~ ^[0-9]+$ ]] || fail "limiar inválido: $value"
done
((WARN_PCT <= CRIT_PCT)) || fail "--warn-pct deve ser menor ou igual a --crit-pct"

# measure: "<size> <used> <avail> <media_bytes> <objects>" for one directory.
measure_script='set -eu
dir="$1"
test -d "$dir" || { echo "volume de mídia ausente: $dir" >&2; exit 4; }
set -- $(df -P -k "$dir" | awk "NR==2 {print \$2, \$3, \$4}")
media=0; objects=0
if test -d "$dir/objects"; then
  media=$(du -sk "$dir/objects" | awk "{print \$1}")
  objects=$(find "$dir/objects" -type f | wc -l | tr -d " ")
fi
echo "$1 $2 $3 $media $objects"'

if [[ -n "$MEDIA_DIR" ]]; then
  read -r size_kb used_kb avail_kb media_kb objects < <(sh -c "$measure_script" sh "$MEDIA_DIR") ||
    fail "não foi possível medir $MEDIA_DIR"
else
  cd "$(dirname "${BASH_SOURCE[0]}")/../.."
  read -r size_kb used_kb avail_kb media_kb objects < <(docker compose exec -T backend sh -c "$measure_script" sh /var/lib/ramuvi/media) ||
    fail "volume de mídia indisponível no container backend"
fi
[[ "${size_kb:-}" =~ ^[0-9]+$ && "$size_kb" -gt 0 ]] || fail "medição inválida do volume"

used_pct=$(( (used_kb * 100 + size_kb - 1) / size_kb ))
free_bytes=$(( avail_kb * 1024 ))
status=OK
reason=""
if ((used_pct >= CRIT_PCT)); then status=CRIT; reason="uso ${used_pct}% >= ${CRIT_PCT}%"
elif ((free_bytes < 2 * MIN_FREE)); then status=CRIT; reason="livre abaixo de 2× o piso de upload"
elif ((used_pct >= WARN_PCT)); then status=WARN; reason="uso ${used_pct}% >= ${WARN_PCT}%"
fi
printf 'MEDIA_CAPACITY status=%s used_pct=%s free_bytes=%s media_bytes=%s objects=%s\n' \
  "$status" "$used_pct" "$free_bytes" "$((media_kb * 1024))" "$objects"
case "$status" in
  OK) exit 0 ;;
  WARN) printf 'ATENÇÃO: %s. Planeje ampliar o disco; nada foi apagado.\n' "$reason" >&2; exit 1 ;;
  *) printf 'CRÍTICO: %s. Uploads podem ser recusados; amplie o disco. Nada foi apagado.\n' "$reason" >&2; exit 2 ;;
esac
