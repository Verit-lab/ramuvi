#!/usr/bin/env bash
# v0.13.2 Content Explorer UX Refinement — same V76, full historical contract.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
source "$SCRIPT_DIR/release-lineage.sh"
VERSION=0.13.2
entry="$(ramuvi_heir_entry "$VERSION")" || fail "release não registrada"
[[ "$entry" == "0.13.2|76|verify-v0.13.2-contract.sh" ]] || fail "registro da release inválido"
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$heir" || fail "herdeira não registrada"
fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.1-contract.sh" >/dev/null
beyond=(backend/src/main/resources/db/migration/V77__*.sql)
[[ "$heir" != "$VERSION" || ! -e "${beyond[0]}" ]] || fail "schema deve permanecer V76"
EXPLORER=frontend/components/ContentExplorer.tsx
grep -q 'floatingMapTools' "$EXPLORER" && grep -q 'onPointerMove={movePan}' "$EXPLORER" || fail "canvas e controles flutuantes ausentes"
grep -q 'onDoubleClick={() => resizeTo(PANEL_DEFAULT)}' "$EXPLORER" || fail "restauração do divisor ausente"
! grep -qE 'Maximizar|Seção anterior|Próxima seção' "$EXPLORER" || fail "controles redundantes"
grep -q '^PGHOST_CHECK=127.0.0.1$' "$SCRIPT_DIR/verify-backup.sh" && grep -q 'pg_isready --host' "$SCRIPT_DIR/verify-backup.sh" || fail "readiness TCP ausente"
test -s scripts/release/tests/test_media_backup_edge_cases.py || fail "regressão de backup de mídia ausente"
for doc in IMPLEMENTATION_PLAN ACCEPTANCE_CRITERIA RELEASE_CANDIDATE; do
  test -s "docs/v0.13.2/$doc.md" || fail "docs/v0.13.2/$doc.md ausente"
done
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.2/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V76, cadeia histórica completa, refinamento do explorador e aceite NO-GO.\n' "$VERSION"
