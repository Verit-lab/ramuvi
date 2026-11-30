#!/usr/bin/env bash
# V84 is additive except for the exact snapshot-only backfill of existing rounds.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail(){ printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.13.5
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.13.5|84|verify-v0.13.5-contract.sh" ]] || fail "release não registrada"
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
if [[ "$heir" != "$VERSION" ]]; then ramuvi_inherited_version_ok "$heir" || fail "herdeira não registrada"; fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.4-contract.sh" >/dev/null
eval "$(awk '/^ramuvi_sql_has_destructive_statement\(\) \{/,/^\}/' "$SCRIPT_DIR/verify-v0.12.7-contract.sh")"
migration=backend/src/main/resources/db/migration/V84__objective_answer_key_revisions.sql
test -f "$migration" || fail "V84 ausente"
backfill='update quiz_rounds r set answer_key_snapshot=q.answer_json from activity_questions q where q.id=r.question_id;'
[[ "$(grep -Fxc "$backfill" "$migration")" == 1 ]] || fail "backfill de snapshot ausente"
! ramuvi_sql_has_destructive_statement <(grep -Fxv "$backfill" "$migration") || fail "V84 contém mutação não autorizada"
grep -q 'create table objective_key_revisions' "$migration" || fail "histórico de chave ausente"
grep -q 'create table objective_score_revisions' "$migration" || fail "histórico de nota ausente"
test -s docs/adr/ADR-0095-objective-key-revision.md || fail "ADR ausente"
if [[ "$heir" == "$VERSION" ]]; then
  for file in backend/src/main/resources/db/migration/V*__*.sql; do
    name="${file##*/}"
    if [[ "$name" =~ ^V([0-9]+)__ ]] && (( 10#${BASH_REMATCH[1]} > 84 )); then
      fail "$name exige nova decisão"
    fi
  done
fi
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.5/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V84, histórico e snapshot de chave, aceite NO-GO.\n' "$VERSION"
