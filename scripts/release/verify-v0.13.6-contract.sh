#!/usr/bin/env bash
# Consolidated successor: preserve historical contracts, V84–V86 in order.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail(){ printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.13.6
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.13.6|86|verify-v0.13.6-contract.sh" ]] || fail "release não registrada"
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
max_head=86
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$heir" || fail "herdeira não registrada"
  # A registered heir may exceed V86 only up to its own registered schema head;
  # its own contract must then pin the newer migrations exactly.
  heir_entry="$(ramuvi_heir_entry "$heir")" || fail "herdeira não registrada"
  heir_head="${heir_entry#*|}"; heir_head="${heir_head%%|*}"
  [[ "$heir_head" =~ ^[0-9]+$ ]] && (( 10#$heir_head >= 86 )) || fail "cabeça da herdeira inválida"
  max_head=$((10#$heir_head))
fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.5-contract.sh" >/dev/null
MIGRATIONS=backend/src/main/resources/db/migration
for version in 84 85 86; do
  files=("$MIGRATIONS"/V"$version"__*.sql)
  [[ "${#files[@]}" == 1 && -f "${files[0]}" ]] || fail "V$version ausente ou duplicada"
done
for file in "$MIGRATIONS"/V*__*.sql; do
  name="${file##*/}"
  if [[ "$name" =~ ^V([0-9]+)__ ]] && (( 10#${BASH_REMATCH[1]} > max_head )); then fail "$name exige nova decisão"; fi
done
eval "$(awk '/^ramuvi_sql_has_destructive_statement\(\) \{/,/^\}/' "$SCRIPT_DIR/verify-v0.12.7-contract.sh")"
v85="$MIGRATIONS/V85__live_lesson_material_grants.sql"
! ramuvi_sql_has_destructive_statement "$v85" || fail "V85 deve ser aditiva"
grep -q 'create table live_lesson_material_grants' "$v85" || fail "concessões ausentes"
grep -q 'uk_live_lesson_material_active' "$v85" || fail "unicidade ausente"
# Allow precisely the two check replacements, not arbitrary destructive SQL.
v86="$MIGRATIONS/V86__word_cloud_response_capacity.sql"
diff -u <(cat <<'SQL'
alter table word_cloud_rounds
    drop constraint ck_word_cloud_round_max_words,
    add constraint ck_word_cloud_round_max_words check (max_words_per_participant between 1 and 10);
alter table activity_steps
    drop constraint ck_activity_steps_word_cloud_max_words,
    add constraint ck_activity_steps_word_cloud_max_words
        check (word_cloud_max_words is null or word_cloud_max_words between 1 and 10);
SQL
) <(grep -vE '^[[:space:]]*(--|$)' "$v86") || fail "V86 deve apenas ampliar os dois limites"
test -s docs/adr/ADR-0098-live-lesson-material-grants.md || fail "ADR ausente"
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.6/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V84/V85/V86 e cadeia histórica; aceite NO-GO.\n' "$VERSION"
