#!/usr/bin/env bash
# Stabilization only: V86 stays unchanged and the operational acceptance remains fail-closed.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.."
source "$SCRIPT_DIR/release-lineage.sh"
VERSION=0.13.7
[[ "$(ramuvi_heir_entry "$VERSION")" == "0.13.7|86|verify-v0.13.7-contract.sh" ]]
heir="${RAMUVI_CONTRACT_HEIR:-$VERSION}"
if [[ "$heir" != "$VERSION" ]]; then
  ramuvi_inherited_version_ok "$heir" || { printf 'ERRO: herdeira não registrada\n' >&2; exit 1; }
fi
ARENA_RELEASE_VERSION="$heir" "$SCRIPT_DIR/check-metadata.sh" >/dev/null
RAMUVI_CONTRACT_HEIR="$heir" "$SCRIPT_DIR/verify-v0.13.6-contract.sh" >/dev/null
python3 "$SCRIPT_DIR/v011-readiness.py" --attestation docs/v0.13.7/RELEASE_ACCEPTANCE_TEMPLATE.json --expected-version "$VERSION" --check-template >/dev/null
printf 'Contrato v%s: V86 preservada, cadeia histórica e aceite NO-GO.\n' "$VERSION"
