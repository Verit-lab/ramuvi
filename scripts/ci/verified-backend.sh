#!/usr/bin/env bash
set -Eeuo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
mode="${1:?stage or verify required}"
dir="${2:?artifact directory required}"
sha="$(git rev-parse HEAD)"
case "$mode" in
  stage)
    mkdir -p "$dir"
    shopt -s nullglob
    jars=(backend/target/ramuvi-api-*.jar)
    [[ "${#jars[@]}" -eq 1 && -s "${jars[0]}" ]] || { echo "Expected exactly one verified backend JAR" >&2; exit 1; }
    cp "${jars[0]}" "$dir/app.jar"
    printf '%s\n' "$sha" > "$dir/revision"
    (cd "$dir"; sha256sum app.jar > SHA256SUMS)
    ;;
  verify)
    ;;
  *) echo "Unknown mode: $mode" >&2; exit 1 ;;
esac
[[ -f "$dir/revision" && "$(cat "$dir/revision")" == "$sha" ]] || { echo "Verified backend revision mismatch" >&2; exit 1; }
# Only the expected artifact is accepted. No arbitrary paths from an artifact manifest.
read -r digest file extra < "$dir/SHA256SUMS"
[[ "$digest" =~ ^[a-f0-9]{64}$ && "$file" == "app.jar" && -z "$extra" ]]
[[ "$(sha256sum "$dir/app.jar" | cut -d ' ' -f1)" == "$digest" ]] || { echo "Verified backend checksum mismatch" >&2; exit 1; }
printf 'Verified backend SHA=%s JAR_SHA256=%s\n' "$sha" "$digest"
