#!/usr/bin/env bash
# v0.13.4 — Declarative Interactive Learning; additive V77/V78, activation OFF.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.13.4
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.13.4|78|verify-v0.13.4-contract.sh" ]] || fail "release não registrada"
ARENA_RELEASE_VERSION="$VERSION" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$VERSION" "$SCRIPT_DIR/verify-v0.13.3-contract.sh" >/dev/null
eval "$(awk '/^ramuvi_sql_has_destructive_statement\(\) \{/,/^\}/' "$SCRIPT_DIR/verify-v0.12.7-contract.sh")"
MIGRATIONS=backend/src/main/resources/db/migration
found=("$MIGRATIONS"/V77__*.sql)
[[ "${#found[@]}" -eq 1 && -f "${found[0]}" ]] || fail "V77 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${found[0]}" || fail "V77 deve ser aditiva"
composition=("$MIGRATIONS"/V78__*.sql)
[[ "${#composition[@]}" -eq 1 && -f "${composition[0]}" ]] || fail "V78 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${composition[0]}" || fail "V78 deve ser aditiva"
grep -q 'interactive_draft_publication_guard' "${composition[0]}" || fail "gate de publicação ausente"
grep -q 'interactive_binding_draft_guard' "${composition[0]}" || fail "gate de vínculo ausente"
beyond=("$MIGRATIONS"/V79__*.sql)
[[ ! -e "${beyond[0]}" ]] || fail "V79 exige nova decisão"
grep -q 'create table interactive_resource_revisions' "${found[0]}" || fail "revisões ausentes"
grep -q 'interactive_revision_immutable' "${found[0]}" || fail "imutabilidade ausente"
grep -q '^APP_INTERACTIVE_ENABLED=false$' .env.example || fail "flag deve iniciar OFF"
SRC=backend/src/main/java/br/com/arenadev/content/interactive
grep -q 'STRICT_DUPLICATE_DETECTION' "$SRC/DeclarativeInteractiveContract.java" || fail "parser estrito ausente"
grep -q 'ConditionalOnProperty(prefix = "app.interactive"' "$SRC/InteractiveResourceController.java" || fail "API não protegida por flag"
test -s frontend/tests/fixtures/declarative-interactive-v1.json || fail "vetores compartilhados ausentes"
test -s docs/adr/ADR-0087-interactive-resource-revisions.md || fail "ADR persistência ausente"
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.4/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V77/V78 aditivas, cadeia histórica completa e aceite NO-GO.\n' "$VERSION"
