#!/usr/bin/env bash
# v0.13.4 — Declarative Interactive Learning; additive V77/V78/V79/V80/V81/V82/V83, activation OFF.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
VERSION=0.13.4
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.13.4|83|verify-v0.13.4-contract.sh" ]] || fail "release não registrada"
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
if [[ "$heir" != "$VERSION" ]]; then ramuvi_inherited_version_ok "$heir" || fail "herdeira não registrada"; fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.3-contract.sh" >/dev/null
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
publication=("$MIGRATIONS"/V79__*.sql)
[[ "${#publication[@]}" -eq 1 && -f "${publication[0]}" ]] || fail "V79 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${publication[0]}" || fail "V79 deve ser aditiva"
grep -q 'interactive_publication_version' "${publication[0]}" || fail "marcador de publicação ausente"
grep -q 'ramuvi.interactive_publication_v1' "${publication[0]}" || fail "contrato de publicação ausente"
grep -q 'interactive_binding_delete_guard' "${publication[0]}" || fail "proteção de remoção ausente"
library=("$MIGRATIONS"/V80__*.sql)
[[ "${#library[@]}" -eq 1 && -f "${library[0]}" ]] || fail "V80 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${library[0]}" || fail "V80 deve ser aditiva"
grep -q 'create table library_interactive_bindings' "${library[0]}" || fail "vínculos da Biblioteca ausentes"
grep -q 'library_interactive_body_guard' "${library[0]}" || fail "proteção de material ausente"
shared=("$MIGRATIONS"/V81__*.sql)
[[ "${#shared[@]}" -eq 1 && -f "${shared[0]}" ]] || fail "V81 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${shared[0]}" || fail "V81 deve ser aditiva"
grep -q 'create table snapshot_interactive_bindings' "${shared[0]}" || fail "vínculos de snapshot ausentes"
grep -q 'snapshot_interactive_binding_guard' "${shared[0]}" || fail "imutabilidade de snapshot ausente"
projection=("$MIGRATIONS"/V82__*.sql)
[[ "${#projection[@]}" -eq 1 && -f "${projection[0]}" ]] || fail "V82 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${projection[0]}" || fail "V82 deve ser aditiva"
grep -q 'create table arena_publication_interactive_bindings' "${projection[0]}" || fail "vínculos de projeção ausentes"
grep -q 'arena_publication_interactive_binding_guard' "${projection[0]}" || fail "imutabilidade de projeção ausente"
grep -q 'arena_publication_interactive_complete' "${projection[0]}" || fail "selagem de projeção ausente"
assessment=("$MIGRATIONS"/V83__*.sql)
[[ "${#assessment[@]}" -eq 1 && -f "${assessment[0]}" ]] || fail "V83 ausente ou duplicada"
! ramuvi_sql_has_destructive_statement "${assessment[0]}" || fail "V83 deve ser aditiva"
grep -q 'ck_assessment_criterion_automatic_question' "${assessment[0]}" || fail "proteção de critério automático ausente"
grep -q 'uk_assessment_criterion_question' "${assessment[0]}" || fail "unicidade de critério por questão ausente"
if [[ "$heir" == "$VERSION" ]]; then
# Reject any successor migration, including a gap (e.g. V85 without V84).
for migration in "$MIGRATIONS"/V*__*.sql; do
  name="${migration##*/}"
  if [[ "$name" =~ ^V([0-9]+)__ ]] && (( 10#${BASH_REMATCH[1]} > 83 )); then
    fail "$name exige nova linhagem de release; v0.13.4 termina em V83"
  fi
done
fi
grep -q 'create table interactive_resource_revisions' "${found[0]}" || fail "revisões ausentes"
grep -q 'interactive_revision_immutable' "${found[0]}" || fail "imutabilidade ausente"
grep -q '^APP_INTERACTIVE_ENABLED=false$' .env.example || fail "flag deve iniciar OFF"
SRC=backend/src/main/java/br/com/arenadev/content/interactive
grep -q 'STRICT_DUPLICATE_DETECTION' "$SRC/DeclarativeInteractiveContract.java" || fail "parser estrito ausente"
grep -q 'ConditionalOnProperty(prefix = "app.interactive"' "$SRC/InteractiveResourceController.java" || fail "API não protegida por flag"
test -s frontend/tests/fixtures/declarative-interactive-v1.json || fail "vetores compartilhados ausentes"
test -s docs/adr/ADR-0093-arena-interactive-publication.md || fail "ADR projeção ausente"
test -s docs/adr/ADR-0087-interactive-resource-revisions.md || fail "ADR persistência ausente"
test -s docs/adr/ADR-0097-live-session-expiry.md || fail "ADR de expiração absoluta ausente"
grep -q 'expiresAtFourHoursUsingNormalCleanupAndRecordsSystemEventOnlyOnce' backend/src/test/java/br/com/arenadev/WordCloudIT.java || fail "regressão de expiração ausente"
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.4/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V77/V78/V79/V80/V81/V82/V83 aditivas, cadeia histórica completa e aceite NO-GO.\n' "$VERSION"
