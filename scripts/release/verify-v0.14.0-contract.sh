#!/usr/bin/env bash
# Candidate only: exact V87 expansion; all historical contracts remain mandatory.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail(){ printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.14.0
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.14.0|87|verify-v0.14.0-contract.sh" ]] || fail "release não registrada"
ARENA_RELEASE_VERSION="$VERSION" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$VERSION" "$SCRIPT_DIR/verify-v0.13.7-contract.sh" >/dev/null
MIGRATIONS=backend/src/main/resources/db/migration
found=("$MIGRATIONS"/V87__*.sql)
[[ "${#found[@]}" == 1 && "${found[0]}" == "$MIGRATIONS/V87__expand_classroom_symbols.sql" && -f "${found[0]}" ]] || fail "V87 ausente, inesperada ou duplicada"
diff -u <(cat <<'SQL'
alter table classrooms drop constraint ck_classrooms_theme_icon;
alter table classrooms add constraint ck_classrooms_theme_icon
    check (theme_icon in ('code', 'terminal', 'database', 'network', 'computer', 'project', 'business', 'math',
        'security', 'food', 'health', 'education', 'design', 'languages', 'environment', 'industry'));
SQL
) <(grep -vE '^[[:space:]]*(--|$)' "${found[0]}") || fail "V87 deve ampliar somente o catálogo de símbolos"
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.14/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V87 exata, cadeia histórica, candidata com aceite NO-GO.\n' "$VERSION"
