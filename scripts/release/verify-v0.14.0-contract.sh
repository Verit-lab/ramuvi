#!/usr/bin/env bash
# Candidate only: exact V87/V89/V90/V91/V92; all historical contracts remain mandatory.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail(){ printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.14.0
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.14.0|92|verify-v0.14.0-contract.sh" ]] || fail "release não registrada"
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
# Pin the complete candidate migration set, including the security invalidation
# in V90 and teams in V91/V92. Do not permit an arbitrary new migration below the registered head.
for file in "$MIGRATIONS"/V*__*.sql; do
  name="${file##*/}"
  if [[ "$name" =~ ^V([0-9]+)__ ]] && (( 10#${BASH_REMATCH[1]} > 86 )); then
    case "$name" in
      V87__expand_classroom_symbols.sql|V89__activity_availability.sql|V90__participant_credential_provenance.sql|V91__session_teams.sql|V92__session_team_scope_integrity.sql) ;;
      *) fail "$name não pertence à candidata integrada" ;;
    esac
  fi
done
# Hashes are pinned to the reviewed and tested DDL (ADR-0102/0103). Do not
# edit a migration that has already been applied, even to update its comments.
(
  cd "$MIGRATIONS"
  sha256sum -c --status <<'HASHES'
632bf2c5a13721db8ff28a0809d07b9f89681ca2c6b8fbe24f151c7d5ed741f9  V89__activity_availability.sql
56a4c5c5b4466e07f56421950d3f2a4cb1b2bf774b39ede7acc1db9f6bf29bcd  V90__participant_credential_provenance.sql
740765930e28e4bd697bacb346842c107fd19925b2c9851e2f86f817e41f8782  V91__session_teams.sql
2dce7eeb2eb0bc8150b2ba4708f9b74c5dbbf00ff85e9f164b711517f7149925  V92__session_team_scope_integrity.sql
HASHES
) || fail "V89/V90/V91/V92 ausente ou divergente do SQL revisado"
test -s docs/adr/ADR-0102-async-activity-authorization.md || fail "ADR-0102 ausente"
test -s docs/adr/ADR-0103-participant-credential-provenance-and-async-locks.md || fail "ADR-0103 ausente"
test -s docs/adr/ADR-0099-equipes-na-aula-e-placar-por-equipe.md || fail "ADR-0099 ausente"
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.14/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V87/V89/V90/V91/V92 exatas, cadeia histórica, candidata com aceite NO-GO.\n' "$VERSION"
